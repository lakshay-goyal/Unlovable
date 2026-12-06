/**
 * The Preview Manager's job consumer: reads `stream:jobs:preview` with its own concurrency,
 * routes each job to the ensure or stop processor, and closes the preview when a job dead-letters.
 */
/**
 * The Preview Manager's job consumer: reads `stream:jobs:preview` with its own concurrency,
 * routes each job to the ensure or stop processor, and closes the preview when a job dead-letters.
 */
import { PermanentJobFailure } from '@repo/durable-job-runtime';
import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { buildPreviewLockKey } from '@repo/utils/constants';
import { PREVIEW_DEAD_LETTER_MESSAGE } from '@repo/utils/constants/services/code-generation-worker';

import { isPreviewLockContentionMessage } from '../locking/preview-errors';

import type {
  PreviewEnsureJobProcessor,
  PreviewProcessorDependencies,
} from './ensure/preview-ensure-job-processor';
import type { PreviewStopJobProcessor } from './preview-stop-job-processor';
import type { PreviewSessionRepository } from '../sessions/preview-session-repository';
import type { CodegenJobPayload, PreviewJobPayload, ProjectStreamEvent } from '@repo/shared-types';
import type { PreviewJobConsumerHandle } from '@repo/shared-types/code-generation-worker/features/preview/jobs/preview-job-consumer';
import type { SandboxGateway } from '@repo/shared-types/code-generation-worker/features/preview/sandbox-gateway';
import type {
  Clock,
  JobConsumerOptions,
  JobEnvelope,
  JobHandlerContext,
  RedisLockProvider,
} from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createPreviewJobRouter(processors: {
  ensure: PreviewEnsureJobProcessor;
  stop: PreviewStopJobProcessor;
}): (envelope: JobEnvelope<PreviewJobPayload>, context: JobHandlerContext) => Promise<void> {
  return async (envelope, context) => {
    const payload = envelope.payload;
    switch (payload.kind) {
      case 'preview.ensure':
        await processors.ensure.processEnsureJob(payload, context);
        return;
      case 'preview.stop':
        await processors.stop.processStopJob(payload, context);
        return;
      default: {
        const unknownKind = (payload as { kind?: unknown }).kind;
        throw new PermanentJobFailure(`Unknown preview job kind "${String(unknownKind)}".`);
      }
    }
  };
}

/**
 * Closes the project's preview when a job gives up (R4) — unless another job is working on that
 * preview right now. A job that died on lock contention, or while the project lock is held, would
 * otherwise fail the session the lock holder is still building (review F3). With `lock` and
 * `sandboxGateway` given (production), the handler takes the project lock and kills the failed
 * session's sandbox so at most one sandbox per project survives (R8).
 */
export function createPreviewDeadLetterHandler(dependencies: {
  sessionRepository: PreviewSessionRepository;
  publishProjectEventSafely: (event: ProjectStreamEvent) => Promise<void>;
  clock: Clock;
  sandboxGateway?: SandboxGateway;
  lock?: { provider: RedisLockProvider; ttlMs: number };
}): JobConsumerOptions<PreviewJobPayload>['onJobDeadLettered'] {
  return async ({ envelope, errorMessage }) => {
    logGenerationPipelineEvent('error', 'codegen.preview.dead_lettered', {
      jobId: envelope?.jobId ?? null,
      projectId: envelope?.payload.projectId ?? null,
      error: errorMessage,
    });
    // An entry we could not even parse names no project, so there is nothing to close.
    if (!envelope) return;

    const projectId = envelope.payload.projectId;
    if (isPreviewLockContentionMessage(errorMessage)) {
      logGenerationPipelineEvent('info', 'codegen.preview.dead_letter_skipped', {
        jobId: envelope.jobId,
        projectId,
        reason: 'lock_contention',
      });
      return;
    }

    const lockHandle = dependencies.lock
      ? await dependencies.lock.provider.acquireLock({
          lockKey: buildPreviewLockKey(projectId),
          ttlMs: dependencies.lock.ttlMs,
        })
      : null;
    if (dependencies.lock && !lockHandle) {
      logGenerationPipelineEvent('info', 'codegen.preview.dead_letter_skipped', {
        jobId: envelope.jobId,
        projectId,
        reason: 'lock_busy',
      });
      return;
    }
    try {
      await failActivePreviewSession(dependencies, {
        jobId: envelope.jobId,
        projectId,
        message: PREVIEW_DEAD_LETTER_MESSAGE,
      });
    } finally {
      await lockHandle?.release();
    }
  };
}

async function failActivePreviewSession(
  dependencies: Parameters<typeof createPreviewDeadLetterHandler>[0],
  input: { jobId: string; projectId: string; message: string }
): Promise<void> {
  const session = await dependencies.sessionRepository.findActivePreviewSessionForProject(
    input.projectId
  );
  if (!session) return;

  if (session.sandboxId && dependencies.sandboxGateway) {
    try {
      await dependencies.sandboxGateway.killSandbox(session.sandboxId);
    } catch (error) {
      // Best effort: the session is failed either way, and E2B pauses the sandbox when idle.
      logGenerationPipelineEvent('warn', 'codegen.preview.dead_letter_kill_failed', {
        jobId: input.jobId,
        projectId: input.projectId,
        sandboxId: session.sandboxId,
        error: describeError(error),
      });
    }
  }
  await dependencies.sessionRepository.markPreviewSessionFailed({
    sessionId: session.id,
    errorMessage: input.message,
    endedAt: dependencies.clock.now(),
  });
  await dependencies.publishProjectEventSafely({
    type: 'preview_failed',
    projectId: input.projectId,
    revisionId: session.revisionId,
    message: input.message,
    willRepair: false,
    createdAt: dependencies.clock.now().toISOString(),
  });
}

let consumer: PreviewJobConsumerHandle | null = null;

/**
 * Builds the production dependencies once and starts reading preview jobs. Never rejects: the
 * entry point calls it with `void`, and a rejection there would end the whole service (legacy
 * codegen worker and sandbox control server included), so a failed start is logged instead.
 */
export async function startPreviewJobConsumer(
  options: {
    createConsumer?: (
      consumerOptions: JobConsumerOptions<PreviewJobPayload>
    ) => PreviewJobConsumerHandle;
  } = {}
): Promise<void> {
  try {
    const started = await buildPreviewJobConsumer(options.createConsumer);
    await started.start();
    // Only a running consumer is kept, so `stopPreviewJobConsumer` never stops one that never started.
    consumer = started;
  } catch (error) {
    logGenerationPipelineEvent('error', 'codegen.preview.consumer.start_failed', {
      error: describeError(error),
    });
  }
}

async function buildPreviewJobConsumer(
  createConsumer:
    | ((consumerOptions: JobConsumerOptions<PreviewJobPayload>) => PreviewJobConsumerHandle)
    | undefined
): Promise<PreviewJobConsumerHandle> {
  // Loaded on start so importing this module opens no database, Redis or E2B connection.
  const {
    CODEGEN_JOBS_STREAM,
    JOB_DEDUPLICATE_SECONDS,
    JOB_RETRY_DELAYS_MS,
    PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
    PREVIEW_JOBS_STREAM,
    PREVIEW_WORKERS_GROUP,
  } = await import('@repo/utils/constants');
  const { parsePreviewJobPayload } = await import('@repo/validation-schemas');
  const runtime = await import('@repo/durable-job-runtime');
  const { createRevisionStoreFromEnvironment } = await import('@repo/project-revisions');
  const { serviceConfiguration } = await import('@repo/utils/config/code-generation-service');
  const { workerEventPublisher } = await import('../../events/worker-event-publisher');
  const { turnRepository } = await import('../../turns/turn-repository');
  const { DevServerController } = await import('../sandbox/dev-server-controller');
  const { createE2bSandboxGateway } = await import('../sandbox/e2b-sandbox-gateway');
  const { createIntervalRepeatingTimer } = await import('../locking/job-keepalive-ticker');
  const { LegacyCodegenPreviewMirror } = await import('../sessions/legacy-codegen-preview-mirror');
  const { PreviewEnsureJobProcessor } = await import('./ensure/preview-ensure-job-processor');
  const { previewSessionRepository } = await import('../sessions/preview-session-repository');
  const { PreviewStopJobProcessor } = await import('./preview-stop-job-processor');

  const sandboxGateway = createE2bSandboxGateway();
  const lockProvider = new runtime.RedisCommandLockProvider({
    redisUrl: serviceConfiguration.redisUrl,
  });
  const dependencies: PreviewProcessorDependencies = {
    sessionRepository: previewSessionRepository,
    sandboxGateway,
    revisionStore: createRevisionStoreFromEnvironment(),
    turnRepository,
    lockProvider,
    codegenJobQueue: new runtime.RedisStreamJobQueue<CodegenJobPayload>({
      redisUrl: serviceConfiguration.redisUrl,
      streamKey: CODEGEN_JOBS_STREAM,
      defaultDeduplicateForSeconds: JOB_DEDUPLICATE_SECONDS,
    }),
    previewJobQueue: new runtime.RedisStreamJobQueue<PreviewJobPayload>({
      redisUrl: serviceConfiguration.redisUrl,
      streamKey: PREVIEW_JOBS_STREAM,
      defaultDeduplicateForSeconds: PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
    }),
    publishProjectEventSafely: workerEventPublisher.publishProjectEventSafely,
    legacyMirror: new LegacyCodegenPreviewMirror({
      sessionRepository: previewSessionRepository,
      publishLegacyCodegenEventSafely: workerEventPublisher.publishLegacyCodegenEventSafely,
      clock: runtime.systemClock,
    }),
    createDevServerController: (publishStageLog) =>
      new DevServerController({ sandboxGateway, publishStageLog }),
    createRepeatingTimer: createIntervalRepeatingTimer,
    clock: runtime.systemClock,
    configuration: serviceConfiguration,
  };

  const consumerOptions: JobConsumerOptions<PreviewJobPayload> = {
    redisUrl: serviceConfiguration.redisUrl,
    streamKey: PREVIEW_JOBS_STREAM,
    groupName: PREVIEW_WORKERS_GROUP,
    workerNamePrefix: 'preview',
    concurrency: serviceConfiguration.previewWorkerConcurrency,
    maxAttempts: serviceConfiguration.jobMaxAttempts,
    retryDelaysMs: JOB_RETRY_DELAYS_MS,
    leaseExtendIntervalMs: serviceConfiguration.jobLeaseExtendIntervalMs,
    reclaimIdleAfterMs: serviceConfiguration.jobReclaimIdleMs,
    blockTimeoutMs: serviceConfiguration.jobBlockTimeoutMs,
    parsePayload: parsePreviewJobPayload,
    handleJob: createPreviewJobRouter({
      ensure: new PreviewEnsureJobProcessor(dependencies),
      stop: new PreviewStopJobProcessor(dependencies),
    }),
    onJobDeadLettered: createPreviewDeadLetterHandler({
      sessionRepository: previewSessionRepository,
      publishProjectEventSafely: workerEventPublisher.publishProjectEventSafely,
      clock: runtime.systemClock,
      sandboxGateway,
      lock: { provider: lockProvider, ttlMs: serviceConfiguration.previewLockTtlMs },
    }),
    log: logGenerationPipelineEvent,
  };
  return createConsumer
    ? createConsumer(consumerOptions)
    : new runtime.RedisStreamJobConsumer<PreviewJobPayload>(consumerOptions);
}

export async function stopPreviewJobConsumer(): Promise<void> {
  await consumer?.stop();
  consumer = null;
}
