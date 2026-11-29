/**
 * The code generation worker queue loop.
 *
 * Blocks on two Redis lists — restore jobs first (short-lived preview restores),
 * then the main generation queue — and dispatches each to its handler in `jobs`.
 * On a Redis outage the client is reconnected and the loop retries; on a job
 * failure the row is marked failed (generation) or the sandbox state is failed
 * (restore) and an error event is published so the client is never left hanging.
 */

import { sleep } from '@repo/durable-job-runtime';
import { CODEGEN_RESTORE_QUEUE, CODEGEN_WORKER_QUEUE } from '@repo/service-integrations';
import {
  logGenerationPipelineEvent,
  type CodeGenerationRestoreWorkerJob,
  type CodeGenerationWorkerJob,
  type CodeGenerationWorkerQueueJob,
} from '@repo/service-integrations/plans';
import { createRedisJsonClient } from '@repo/service-integrations/redis';

import { redisRetryMs, redisUrl } from './config';
import { publishSafely } from './events';
import { isRestoreJob, processJob, processRestoreJob } from './jobs';
import { markFailed, updateSandboxControlState } from './repository';

let workerClient = createRedisJsonClient(redisUrl);

export async function startWorker() {
  logGenerationPipelineEvent('info', 'codegen.worker.start', {
    queues: `${CODEGEN_RESTORE_QUEUE},${CODEGEN_WORKER_QUEUE}`,
  });

  for (;;) {
    let job: CodeGenerationWorkerQueueJob | null = null;

    try {
      job = await workerClient.blockingPopJson<CodeGenerationRestoreWorkerJob>(
        CODEGEN_RESTORE_QUEUE,
        1
      );

      if (!job) {
        job = await workerClient.blockingPopJson<CodeGenerationWorkerJob>(CODEGEN_WORKER_QUEUE, 0);
      }
    } catch (error) {
      logGenerationPipelineEvent('error', 'codegen.worker.redis.queue_unavailable', {
        queues: `${CODEGEN_RESTORE_QUEUE},${CODEGEN_WORKER_QUEUE}`,
        retryMs: redisRetryMs,
        error: error instanceof Error ? error.message : 'Unknown Redis error',
      });
      await workerClient.disconnect();
      workerClient = createRedisJsonClient(redisUrl);
      await sleep(redisRetryMs);
      continue;
    }

    if (!job) {
      continue;
    }

    try {
      if (isRestoreJob(job)) {
        await processRestoreJob(job);
      } else {
        await processJob(job);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Code generation failed.';
      const jobFields = isRestoreJob(job)
        ? {
            codeGenerationId: job.codeGenerationId,
            workerId: job.workerId,
          }
        : {
            jobId: job.jobId,
            planId: job.planId,
            codeGenerationId: job.codeGenerationId,
            workerId: job.workerId,
          };

      logGenerationPipelineEvent('error', 'codegen.worker.job.failed', {
        ...jobFields,
        error: message,
      });

      if (!isRestoreJob(job)) {
        try {
          await markFailed(job, message);
        } catch (markFailedError) {
          logGenerationPipelineEvent('error', 'codegen.worker.db.mark_failed.failed', {
            jobId: job.jobId,
            codeGenerationId: job.codeGenerationId,
            error:
              markFailedError instanceof Error ? markFailedError.message : 'Unknown database error',
          });
        }

        await publishSafely({
          type: 'error',
          jobId: job.jobId,
          codeGenerationId: job.codeGenerationId,
          planId: job.planId,
          workerId: job.workerId,
          message,
          createdAt: new Date().toISOString(),
        });
      } else {
        await updateSandboxControlState(job.codeGenerationId, {
          status: 'failed',
          errorMessage: message,
        });

        await publishSafely({
          type: 'sandbox_error',
          jobId: job.jobId,
          codeGenerationId: job.codeGenerationId,
          planId: job.planId,
          workerId: job.workerId,
          message,
          createdAt: new Date().toISOString(),
        });
      }
    }
  }
}
