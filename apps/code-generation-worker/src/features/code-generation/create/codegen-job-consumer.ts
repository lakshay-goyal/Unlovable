import {
  RedisStreamJobConsumer,
  RedisStreamJobQueue,
  systemClock,
} from '@repo/durable-job-runtime';
import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { serviceConfiguration } from '@repo/utils/config/code-generation-service';
import {
  CODEGEN_JOBS_STREAM,
  CODEGEN_WORKERS_GROUP,
  JOB_RETRY_DELAYS_MS,
  PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
  PREVIEW_JOBS_STREAM,
} from '@repo/utils/constants';
import { CODEGEN_DEAD_LETTER_MESSAGE } from '@repo/utils/constants/services/code-generation-worker';
import { parseCodegenJobPayload } from '@repo/validation-schemas';

import { workerEventPublisher } from '../../events/worker-event-publisher';
import { routeCodegenJobToProcessor } from '../../jobs/codegen-job-router';
import { turnRepository } from '../../turns/turn-repository';

import { enqueueStopOfWarmPreviewSafely } from './create-job-context';
import { buildLegacyErrorEvent, buildTurnFailedEvent } from './create-job-events';
import { createJobRepository } from './create-job-repository';

import type { CodegenJobPayload, PreviewJobPayload } from '@repo/shared-types';
import type {
  CodegenDeadLetterDependencies,
  CodegenJobConsumerHandle,
} from '@repo/shared-types/code-generation-worker/features/code-generation/create/codegen-job-consumer';
import type {
  JobConsumerOptions,
  JobEnvelope,
} from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

export type { CodegenDeadLetterDependencies } from '@repo/shared-types/code-generation-worker/features/code-generation/create/codegen-job-consumer';
/**
 * Starts and stops the durable codegen job consumer (spec 06 of feature 001-architecture-revamp).
 *
 * Jobs are read from `stream:jobs:codegen` by the `codegen-workers` consumer group. A job is
 * acknowledged only after its handler finishes, so a crash leaves it pending for another worker
 * (the old BLPOP loop lost it). A job that fails too many times is dead-lettered; the handler below
 * then fails its turn so the user sees an error instead of a spinner forever.
 * Called by `src/index.ts` when the replica runs the `codegen` role.
 */

let activeCodegenJobConsumer: CodegenJobConsumerHandle | null = null;

function readCodegenPayloadOrNull(rawPayload: unknown): CodegenJobPayload | null {
  try {
    return parseCodegenJobPayload(rawPayload);
  } catch {
    return null;
  }
}

/** Fails the turn of a job the queue gave up on; an unreadable entry is only logged. */
export async function markDeadLetteredCodegenJobAsFailed(
  input: {
    envelope: JobEnvelope<CodegenJobPayload> | null;
    rawEntry: string;
    errorMessage: string;
  },
  dependencies: CodegenDeadLetterDependencies
): Promise<void> {
  // Step 1: without a readable envelope and payload there is no turn to fail.
  const payload = input.envelope ? readCodegenPayloadOrNull(input.envelope.payload) : null;
  if (input.envelope === null || payload === null) {
    logGenerationPipelineEvent('error', 'codegen.consumer.dead_letter.unreadable', {
      rawEntryLength: input.rawEntry.length,
    });
    return;
  }
  const jobId = input.envelope.jobId;

  // Step 2: fail the turn; a turn that already finished keeps its final status.
  // The queue's last error is internal detail: log it, show the user a plain message.
  logGenerationPipelineEvent('error', 'codegen.consumer.dead_letter.last_error', {
    jobId,
    turnId: payload.turnId,
    error: input.errorMessage,
  });
  const message = CODEGEN_DEAD_LETTER_MESSAGE;
  const moved = await dependencies.turnRepository.markTurnAsFailed({
    turnId: payload.turnId,
    reason: 'dead_letter',
    message,
  });
  if (!moved) {
    logGenerationPipelineEvent('warn', 'codegen.consumer.dead_letter.turn_already_finished', {
      jobId,
      turnId: payload.turnId,
    });
    return;
  }

  // Step 3: create jobs also fail the legacy row the web playground reads.
  const createdAt = dependencies.clock.now().toISOString();
  if (payload.kind === 'codegen.create') {
    await dependencies.createJobRepository.markCodeGenerationAsFailed({
      codeGenerationId: payload.codeGenerationId,
      message,
    });
    await dependencies.eventPublisher.publishLegacyCodegenEventSafely(
      buildLegacyErrorEvent({
        jobId,
        codeGenerationId: payload.codeGenerationId,
        planId: payload.planId,
        workerId: 'dead-letter',
        message,
        createdAt,
      })
    );
    // A failed create never shows a revision: release the sandbox warmed for it.
    await enqueueStopOfWarmPreviewSafely(dependencies.previewJobQueue, payload);
  }

  // Step 4: tell the project page.
  await dependencies.eventPublisher.publishProjectEventSafely(
    buildTurnFailedEvent({
      projectId: payload.projectId,
      turnId: payload.turnId,
      reason: 'dead_letter',
      message,
      createdAt,
    })
  );
  logGenerationPipelineEvent('warn', 'codegen.consumer.dead_letter.marked_failed', {
    jobId,
    turnId: payload.turnId,
    kind: payload.kind,
  });
}

export function buildCodegenJobConsumerOptions(
  dependencies: Partial<CodegenDeadLetterDependencies> = {}
): JobConsumerOptions<CodegenJobPayload> {
  const deadLetterDependencies: CodegenDeadLetterDependencies = {
    turnRepository: dependencies.turnRepository ?? turnRepository,
    createJobRepository: dependencies.createJobRepository ?? createJobRepository,
    eventPublisher: dependencies.eventPublisher ?? workerEventPublisher,
    clock: dependencies.clock ?? systemClock,
    previewJobQueue:
      dependencies.previewJobQueue ??
      new RedisStreamJobQueue<PreviewJobPayload>({
        redisUrl: serviceConfiguration.redisUrl,
        streamKey: PREVIEW_JOBS_STREAM,
        defaultDeduplicateForSeconds: PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
      }),
  };

  return {
    redisUrl: serviceConfiguration.redisUrl,
    streamKey: CODEGEN_JOBS_STREAM,
    groupName: CODEGEN_WORKERS_GROUP,
    workerNamePrefix: 'codegen',
    concurrency: serviceConfiguration.codegenWorkerConcurrency,
    maxAttempts: serviceConfiguration.jobMaxAttempts,
    retryDelaysMs: JOB_RETRY_DELAYS_MS,
    leaseExtendIntervalMs: serviceConfiguration.jobLeaseExtendIntervalMs,
    reclaimIdleAfterMs: serviceConfiguration.jobReclaimIdleMs,
    blockTimeoutMs: serviceConfiguration.jobBlockTimeoutMs,
    parsePayload: parseCodegenJobPayload,
    handleJob: routeCodegenJobToProcessor,
    onJobDeadLettered: (input) => markDeadLetteredCodegenJobAsFailed(input, deadLetterDependencies),
    log: logGenerationPipelineEvent,
  };
}

/**
 * Tests pass a fake consumer factory; production uses the Redis Streams consumer. Never rejects:
 * the entry point calls it with `void`, and an unhandled rejection there would end the whole
 * service (preview roles and sandbox control server included), so a failed start is logged.
 */
export async function startCodegenJobConsumer(
  createConsumer: (options: JobConsumerOptions<CodegenJobPayload>) => CodegenJobConsumerHandle = (
    options
  ) => new RedisStreamJobConsumer(options)
): Promise<void> {
  try {
    const options = buildCodegenJobConsumerOptions();
    const started = createConsumer(options);
    await started.start();
    // Only a running consumer is kept, so `stopCodegenJobConsumer` never stops one that never started.
    activeCodegenJobConsumer = started;
    logGenerationPipelineEvent('info', 'codegen.consumer.start', {
      streamKey: options.streamKey,
      groupName: options.groupName,
      concurrency: options.concurrency,
    });
  } catch (error) {
    logGenerationPipelineEvent('error', 'codegen.consumer.start_failed', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/** In-flight jobs finish or stay pending, so another worker reclaims them after a restart. */
export async function stopCodegenJobConsumer(): Promise<void> {
  await activeCodegenJobConsumer?.stop();
  activeCodegenJobConsumer = null;
}
