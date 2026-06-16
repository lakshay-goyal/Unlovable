import {
  logPlanProcess,
  type GeneratedPlan,
  type PlanWorkerJob,
  type QueryMeaning,
  type QueryValidationResult,
} from '@repo/config/plans';
import { db } from '@repo/db';
import { promptPlan } from '@repo/db/schema';
import { eq } from 'drizzle-orm';

/** Persistence for a plan job's lifecycle transitions on the `promptPlan` row. */

/** Mark the plan as running and record the claiming worker. */
export async function markRunning(job: PlanWorkerJob) {
  logPlanProcess('info', 'worker.db.mark_running.start', {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
  });
  await db
    .update(promptPlan)
    .set({
      status: 'running',
      workerId: job.workerId,
      startedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(promptPlan.id, job.planId));
  logPlanProcess('info', 'worker.db.mark_running.success', {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
  });
}

/** Mark the plan as completed and store the generated plan. */
export async function markCompleted(job: PlanWorkerJob, plan: GeneratedPlan) {
  logPlanProcess('info', 'worker.db.mark_completed.start', {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
    sections: plan.sections.length,
  });
  await db
    .update(promptPlan)
    .set({
      status: 'completed',
      generatedPlan: plan,
      completedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(promptPlan.id, job.planId));
  logPlanProcess('info', 'worker.db.mark_completed.success', {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
    sections: plan.sections.length,
  });
}

/** Store the query validation result on the plan row. */
export async function markQueryValidation(
  job: PlanWorkerJob,
  validation: QueryValidationResult
) {
  logPlanProcess('info', 'worker.db.query_validation.start', {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
    status: validation.status,
  });
  await db
    .update(promptPlan)
    .set({
      queryValidation: validation,
      updatedAt: new Date(),
    })
    .where(eq(promptPlan.id, job.planId));
  logPlanProcess('info', 'worker.db.query_validation.success', {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
    status: validation.status,
  });
}

/** Store the extracted query meaning on the plan row. */
export async function markQueryMeaning(job: PlanWorkerJob, meaning: QueryMeaning) {
  logPlanProcess('info', 'worker.db.query_meaning.start', {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
  });
  await db
    .update(promptPlan)
    .set({
      queryMeaning: meaning,
      updatedAt: new Date(),
    })
    .where(eq(promptPlan.id, job.planId));
  logPlanProcess('info', 'worker.db.query_meaning.success', {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
  });
}

/** Mark the plan as failed and record the error message. */
export async function markFailed(job: PlanWorkerJob, message: string) {
  logPlanProcess('warn', 'worker.db.mark_failed.start', {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
    error: message,
  });
  await db
    .update(promptPlan)
    .set({
      status: 'failed',
      errorMessage: message,
      completedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(promptPlan.id, job.planId));
  logPlanProcess('warn', 'worker.db.mark_failed.success', {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
  });
}
