// Shared failure path for a plan job: write `failed` on the row and publish one `error` event.
// Called by `plan-job-processor.ts` when a stage throws after the plan was claimed.
import { logGenerationPipelineEvent, type PlanWorkerJob } from '@repo/service-integrations/plans';
import { LlmFinishReasonError } from '@repo/shared-types/plan-generation-worker/features/plans/prompt-analysis/model-response-completion-checks';
import { LlmRequestTimeoutError } from '@repo/shared-types/plan-generation-worker/features/plans/prompt-analysis/openrouter-prompt-analysis-model';
import { PLAN_FAILURE_MESSAGES } from '@repo/utils/config/plan-generation';

import type { PlanJobDependencies } from './plan-job-processor';

/** Raw error text for the logs only; it never reaches the client. */
function describePlanFailureForLogs(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

/**
 * The message a user sees for a failed plan. Stage errors carry internal detail (schema issues,
 * provider replies, database errors), so they map to a short, friendly message instead.
 */
function describePlanFailureForUser(error: unknown): string {
  if (
    error instanceof LlmRequestTimeoutError ||
    (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError'))
  ) {
    return PLAN_FAILURE_MESSAGES.timeout;
  }
  if (error instanceof LlmFinishReasonError) {
    if (error.finishReason === 'length') {
      return PLAN_FAILURE_MESSAGES.cutOff;
    }
    if (error.finishReason === 'content_filter') {
      return PLAN_FAILURE_MESSAGES.blocked;
    }
  }
  return PLAN_FAILURE_MESSAGES.generic;
}

/**
 * Record a stage failure: mark the plan failed and tell the client with one `error` event.
 * The client and the row get the friendly message; the raw error is logged.
 * When the row was already finished by someone else (e.g. the stale-plan reaper, which published
 * its own error), nothing is published so the client does not see two errors.
 */
export async function recordPlanJobFailure(input: {
  job: PlanWorkerJob;
  error: unknown;
  dependencies: PlanJobDependencies;
}): Promise<void> {
  const { job, error, dependencies } = input;
  const message = describePlanFailureForUser(error);
  const logFields = { jobId: job.jobId, planId: job.planId, workerId: job.workerId };

  logGenerationPipelineEvent('error', 'worker.job.failed', {
    ...logFields,
    error: describePlanFailureForLogs(error),
  });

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
