// Shared failure path for a plan job: write `failed` on the row and publish one `error` event.
// Called by `plan-job-processor.ts` when a stage throws after the plan was claimed.
// Shared failure path for a plan job: write `failed` on the row and publish one `error` event.
// Called by `plan-job-processor.ts` when a stage throws after the plan was claimed.
// Shared failure path for a plan job: write `failed` on the row and publish one `error` event.
// Called by `plan-job-processor.ts` when a stage throws after the plan was claimed.
// Shared failure path for a plan job: write `failed` on the row and publish one `error` event.
// Called by `plan-job-processor.ts` when a stage throws after the plan was claimed.
import { logGenerationPipelineEvent, type PlanWorkerJob } from '@repo/service-integrations/plans';

import type { PlanJobDependencies } from './plan-job-processor';

/**
 * Record a stage failure: mark the plan failed and tell the client with one `error` event.
 * When the row was already finished by someone else (e.g. the stale-plan reaper, which published
 * its own error), nothing is published so the client does not see two errors.
 */
export async function recordPlanJobFailure(input: {
  job: PlanWorkerJob;
  message: string;
  dependencies: PlanJobDependencies;
}): Promise<void> {
  const { job, message, dependencies } = input;
  const logFields = { jobId: job.jobId, planId: job.planId, workerId: job.workerId };

  logGenerationPipelineEvent('error', 'worker.job.failed', { ...logFields, error: message });

  let markedFailed = true;
  try {
    markedFailed = await dependencies.repository.markPlanAsFailedIfNotFinished({
      planId: job.planId,
      message,
    });
  } catch (markFailedError) {
    // Postgres is down: still tell the client the plan failed.
    logGenerationPipelineEvent('error', 'worker.db.mark_failed.failed', {
      ...logFields,
      error: markFailedError instanceof Error ? markFailedError.message : 'Unknown database error',
    });
  }

  if (!markedFailed) {
    logGenerationPipelineEvent('info', 'worker.job.failure_already_recorded', logFields);
    return;
  }

  await dependencies.publishEvent({
    type: 'error',
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
    message,
    createdAt: dependencies.clock.now().toISOString(),
  });
}
