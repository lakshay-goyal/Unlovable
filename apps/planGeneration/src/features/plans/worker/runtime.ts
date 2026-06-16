import { PLAN_WORKER_QUEUE } from '@repo/config';
import { logPlanProcess, type PlanWorkerJob } from '@repo/config/plans';
import { sleep } from '@repo/pipeline-runtime';

import { REDIS_RETRY_MS } from '../config';
import { publishSafely } from './events';
import { processJob } from './processor';
import { markFailed } from './repository';
import { createRedisClient } from './redis';

/** Dedicated Redis client for blocking queue pops; reconnected on failure. */
let workerClient = createRedisClient();

/** Persist + publish a job failure, logging any secondary errors. */
async function handleJobFailure(job: PlanWorkerJob, error: unknown) {
  const message = error instanceof Error ? error.message : 'Plan generation failed.';

  logPlanProcess('error', 'worker.job.failed', {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
    error: message,
  });

  try {
    await markFailed(job, message);
  } catch (markFailedError) {
    logPlanProcess('error', 'worker.db.mark_failed.failed', {
      jobId: job.jobId,
      planId: job.planId,
      workerId: job.workerId,
      error:
        markFailedError instanceof Error ? markFailedError.message : 'Unknown database error',
    });
  }

  await publishSafely({
    type: 'error',
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
    message,
    createdAt: new Date().toISOString(),
  });
}

/** Long-running loop: pull jobs off the queue and process them sequentially. */
export async function startWorker() {
  logPlanProcess('info', 'worker.start', {
    queue: PLAN_WORKER_QUEUE,
  });

  for (;;) {
    let job: PlanWorkerJob | null = null;

    try {
      job = await workerClient.blockingPopJson<PlanWorkerJob>(PLAN_WORKER_QUEUE, 0);
    } catch (error) {
      logPlanProcess('error', 'worker.redis.queue_unavailable', {
        queue: PLAN_WORKER_QUEUE,
        retryMs: REDIS_RETRY_MS,
        error: error instanceof Error ? error.message : 'Unknown Redis error',
      });
      workerClient.disconnect();
      workerClient = createRedisClient();
      await sleep(REDIS_RETRY_MS);
      continue;
    }

    if (!job) {
      continue;
    }

    logPlanProcess('info', 'worker.queue.job.received', {
      jobId: job.jobId,
      planId: job.planId,
      workerId: job.workerId,
      queue: PLAN_WORKER_QUEUE,
    });

    try {
      await processJob(job);
    } catch (error) {
      await handleJobFailure(job, error);
    }
  }
}
