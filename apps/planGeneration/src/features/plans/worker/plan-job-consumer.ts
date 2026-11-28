import {
  JOB_DEFAULT_MAX_ATTEMPTS,
  JOB_RETRY_DELAYS_MS,
  PLAN_JOBS_STREAM,
  PLAN_WORKERS_GROUP,
} from '@repo/config';
import { logPlanProcess, type PlanWorkerJob } from '@repo/config/plans';
import { parsePlanJobPayload } from '@repo/validation';
import {
  RedisStreamJobConsumer,
  type Clock,
  type JobConsumerOptions,
  type JobEnvelope,
  type JobHandlerContext,
} from '@repo/pipeline-runtime';
import type { PlanGenerateJobPayload } from '@repo/types';

import {
  DEAD_LETTERED_PLAN_MESSAGE,
  PLAN_JOB_BLOCK_TIMEOUT_MS,
  PLAN_JOB_LEASE_EXTEND_INTERVAL_MS,
  PLAN_JOB_RECLAIM_IDLE_MS,
  PLAN_WORKER_CONCURRENCY,
  REDIS_URL,
} from '../config';
import {
  loadProductionPlanJobDependencies,
  runPlanJob,
  type PlanJobDependencies,
} from './plan-job-processor';

/**
 * Reads plan jobs from the durable stream `stream:jobs:plan`. The stream keeps a job pending until
 * its handler finishes, retries thrown jobs with back-off, and dead-letters a job after
 * `JOB_DEFAULT_MAX_ATTEMPTS`, so a crash or deploy mid-job no longer loses it.
 */
type PlanJobEnvelope = JobEnvelope<PlanGenerateJobPayload>;
type PlanJobConsumer = { start(): Promise<void>; stop(): Promise<void> };
type CreatePlanJobConsumer = (
  options: JobConsumerOptions<PlanGenerateJobPayload>
) => PlanJobConsumer;
type LoadPlanJobDependencies = () => Promise<PlanJobDependencies>;

function buildPlanWorkerJobFromEnvelope(
  envelope: PlanJobEnvelope,
  context: JobHandlerContext,
  clock: Clock
): PlanWorkerJob {
  const { planId, userId, prompt, techStack, mode, createdAt } = envelope.payload;
  return {
    jobId: envelope.jobId,
    planId,
    userId,
    prompt,
    techStack,
    mode,
    createdAt,
    workerId: context.workerName,
    assignedAt: clock.now().toISOString(),
  };
}

export function createPlanJobHandler(
  dependencies: PlanJobDependencies
): (envelope: PlanJobEnvelope, context: JobHandlerContext) => Promise<void> {
  return async (envelope, context) => {
    const job = buildPlanWorkerJobFromEnvelope(envelope, context, dependencies.clock);
    await runPlanJob(job, dependencies);
  };
}

function readPlanId(envelope: PlanJobEnvelope | null): string | null {
  const planId: unknown = envelope?.payload?.planId;
  return typeof planId === 'string' && planId.length > 0 ? planId : null;
}

/** Called once the queue gives up on a job: fail its plan so the user is not left waiting. */
export function createPlanDeadLetterHandler(
  dependencies: PlanJobDependencies
): (input: {
  envelope: PlanJobEnvelope | null;
  rawEntry: string;
  errorMessage: string;
}) => Promise<void> {
  return async ({ envelope, rawEntry, errorMessage }) => {
    const planId = readPlanId(envelope);
    if (!envelope || !planId) {
      // No plan to fail; log only the size so a broken entry cannot flood the logs.
      logPlanProcess('error', 'worker.job.dead_letter_unreadable', {
        rawEntryLength: rawEntry.length,
        error: errorMessage,
      });
      return;
    }

    try {
      const markedFailed = await dependencies.repository.markPlanAsFailedIfNotFinished({
        planId,
        message: DEAD_LETTERED_PLAN_MESSAGE,
      });
      if (!markedFailed) {
        // The plan already finished; nothing for the client to hear.
        return;
      }
      await dependencies.publishEvent({
        type: 'error',
        jobId: envelope.jobId,
        planId,
        workerId: 'dead-letter',
        message: DEAD_LETTERED_PLAN_MESSAGE,
        createdAt: dependencies.clock.now().toISOString(),
      });
    } catch (error) {
      logPlanProcess('error', 'worker.job.dead_letter_record_failed', {
        jobId: envelope.jobId,
        planId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };
}

let consumer: PlanJobConsumer | null = null;

/**
 * Dead-letter callback that loads its collaborators first. A loading failure (missing
 * `DATABASE_URL`, import error) is logged and swallowed: the dead-letter handler never throws.
 */
function createLazyPlanDeadLetterHandler(
  loadDependencies: LoadPlanJobDependencies
): JobConsumerOptions<PlanGenerateJobPayload>['onJobDeadLettered'] {
  return async (input) => {
    let dependencies: PlanJobDependencies;
    try {
      dependencies = await loadDependencies();
    } catch (error) {
      logPlanProcess('error', 'worker.job.dead_letter_record_failed', {
        jobId: input.envelope?.jobId,
        planId: readPlanId(input.envelope) ?? undefined,
        error: error instanceof Error ? error.message : String(error),
      });
      return;
    }
    await createPlanDeadLetterHandler(dependencies)(input);
  };
}

export async function startPlanJobConsumer(
  createConsumer: CreatePlanJobConsumer = (options) => new RedisStreamJobConsumer(options),
  loadDependencies: LoadPlanJobDependencies = loadProductionPlanJobDependencies
): Promise<void> {
  if (consumer) {
    return;
  }

  const startingConsumer = createConsumer({
    redisUrl: REDIS_URL,
    streamKey: PLAN_JOBS_STREAM,
    groupName: PLAN_WORKERS_GROUP,
    workerNamePrefix: 'plan',
    concurrency: PLAN_WORKER_CONCURRENCY,
    maxAttempts: JOB_DEFAULT_MAX_ATTEMPTS,
    retryDelaysMs: JOB_RETRY_DELAYS_MS,
    leaseExtendIntervalMs: PLAN_JOB_LEASE_EXTEND_INTERVAL_MS,
    reclaimIdleAfterMs: PLAN_JOB_RECLAIM_IDLE_MS,
    blockTimeoutMs: PLAN_JOB_BLOCK_TIMEOUT_MS,
    parsePayload: parsePlanJobPayload,
    // Production collaborators load on the first job, so starting opens no database connection.
    // A loading failure in handleJob rejects, so the queue retries and finally dead-letters it.
    handleJob: async (envelope, context) =>
      createPlanJobHandler(await loadDependencies())(envelope, context),
    onJobDeadLettered: createLazyPlanDeadLetterHandler(loadDependencies),
    log: logPlanProcess,
  });
  consumer = startingConsumer;

  logPlanProcess('info', 'worker.start', { stream: PLAN_JOBS_STREAM });
  try {
    await startingConsumer.start();
  } catch (error) {
    // Forget the broken consumer so the next call builds a fresh one.
    if (consumer === startingConsumer) {
      consumer = null;
    }
    throw error;
  }
}

/** Stop reading new jobs and wait for in-flight ones; unfinished entries stay pending for others. */
export async function stopPlanJobConsumer(): Promise<void> {
  const runningConsumer = consumer;
  consumer = null;
  await runningConsumer?.stop();
  logPlanProcess('info', 'worker.stop', { stream: PLAN_JOBS_STREAM });
}
