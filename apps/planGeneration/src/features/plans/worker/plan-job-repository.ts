import {
  logPlanProcess,
  type GeneratedPlan,
  type PlanWorkerJob,
  type QueryMeaning,
  type QueryValidationResult,
} from '@repo/config/plans';
import type { db } from '@repo/db';
import { promptPlan } from '@repo/db/schema';
import { PermanentJobFailure } from '@repo/pipeline-runtime';
import { and, eq, inArray } from 'drizzle-orm';

/**
 * Status writes for a plan job on its `prompt_plan` row. Every write only moves the plan forward
 * (queued → running → completed/failed), so a replayed or late job can never undo a finished plan.
 */
export type PlanRunningClaim = 'started' | 'already_finished' | 'missing';

export interface PlanJobRepository {
  markPlanAsRunningIfStillWaiting(job: PlanWorkerJob): Promise<PlanRunningClaim>;
  saveQueryValidationWhileRunning(
    job: PlanWorkerJob,
    validation: QueryValidationResult
  ): Promise<boolean>;
  saveQueryMeaningWhileRunning(job: PlanWorkerJob, meaning: QueryMeaning): Promise<boolean>;
  markPlanAsCompletedWhileRunning(job: PlanWorkerJob, plan: GeneratedPlan): Promise<boolean>;
  markPlanAsFailedIfNotFinished(input: { planId: string; message: string }): Promise<boolean>;
}

/** Statuses a plan can still be started or failed from. */
const NOT_FINISHED_STATUSES = ['queued', 'assigned', 'running'];
const FINISHED_STATUSES = ['completed', 'failed'];

function jobLogFields(job: PlanWorkerJob) {
  return { jobId: job.jobId, planId: job.planId, workerId: job.workerId };
}

/** The drizzle database; production passes `db` from `@repo/db`, tests pass their own. */
type PlanDatabase = typeof db;

export class PostgresPlanJobRepository implements PlanJobRepository {
  // Taken as an argument (not defaulted to `db`) so importing this module needs no DATABASE_URL.
  constructor(private readonly database: PlanDatabase) {}

  async markPlanAsRunningIfStillWaiting(job: PlanWorkerJob): Promise<PlanRunningClaim> {
    logPlanProcess('info', 'worker.db.mark_running.start', jobLogFields(job));
    // queued/assigned/running → running (running again when an earlier attempt crashed)
    const claimed = await this.database
      .update(promptPlan)
      .set({
        status: 'running',
        workerId: job.workerId,
        startedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(promptPlan.id, job.planId), inArray(promptPlan.status, NOT_FINISHED_STATUSES)))
      .returning({ id: promptPlan.id });

    if (claimed.length > 0) {
      logPlanProcess('info', 'worker.db.mark_running.success', jobLogFields(job));
      return 'started';
    }

    const [existing] = await this.database
      .select({ status: promptPlan.status })
      .from(promptPlan)
      .where(eq(promptPlan.id, job.planId));

    if (!existing) {
      return 'missing';
    }
    if (FINISHED_STATUSES.includes(existing.status)) {
      return 'already_finished';
    }
    // Any other status (e.g. `saved`) was never queued for this job; retrying cannot help (Q5).
    throw new PermanentJobFailure(
      `Plan ${job.planId} is in status "${existing.status}" and cannot be started.`
    );
  }

  async saveQueryValidationWhileRunning(
    job: PlanWorkerJob,
    validation: QueryValidationResult
  ): Promise<boolean> {
    logPlanProcess('info', 'worker.db.query_validation.start', {
      ...jobLogFields(job),
      status: validation.status,
    });
    // running → running (stores the validation)
    const saved = await this.database
      .update(promptPlan)
      .set({ queryValidation: validation, updatedAt: new Date() })
      .where(and(eq(promptPlan.id, job.planId), eq(promptPlan.status, 'running')))
      .returning({ id: promptPlan.id });
    logPlanProcess('info', 'worker.db.query_validation.success', {
      ...jobLogFields(job),
      saved: saved.length > 0,
    });
    return saved.length > 0;
  }

  async saveQueryMeaningWhileRunning(job: PlanWorkerJob, meaning: QueryMeaning): Promise<boolean> {
    logPlanProcess('info', 'worker.db.query_meaning.start', jobLogFields(job));
    // running → running (stores the meaning)
    const saved = await this.database
      .update(promptPlan)
      .set({ queryMeaning: meaning, updatedAt: new Date() })
      .where(and(eq(promptPlan.id, job.planId), eq(promptPlan.status, 'running')))
      .returning({ id: promptPlan.id });
    logPlanProcess('info', 'worker.db.query_meaning.success', {
      ...jobLogFields(job),
      saved: saved.length > 0,
    });
    return saved.length > 0;
  }

  async markPlanAsCompletedWhileRunning(job: PlanWorkerJob, plan: GeneratedPlan): Promise<boolean> {
    logPlanProcess('info', 'worker.db.mark_completed.start', {
      ...jobLogFields(job),
      sections: plan.sections.length,
    });
    // running → completed
    const saved = await this.database
      .update(promptPlan)
      .set({
        status: 'completed',
        generatedPlan: plan,
        completedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(promptPlan.id, job.planId), eq(promptPlan.status, 'running')))
      .returning({ id: promptPlan.id });
    logPlanProcess('info', 'worker.db.mark_completed.success', {
      ...jobLogFields(job),
      saved: saved.length > 0,
    });
    return saved.length > 0;
  }

  async markPlanAsFailedIfNotFinished(input: {
    planId: string;
    message: string;
  }): Promise<boolean> {
    logPlanProcess('warn', 'worker.db.mark_failed.start', {
      planId: input.planId,
      error: input.message,
    });
    // queued/assigned/running → failed
    const failed = await this.database
      .update(promptPlan)
      .set({
        status: 'failed',
        errorMessage: input.message,
        completedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(eq(promptPlan.id, input.planId), inArray(promptPlan.status, NOT_FINISHED_STATUSES))
      )
      .returning({ id: promptPlan.id });
    logPlanProcess('warn', 'worker.db.mark_failed.success', {
      planId: input.planId,
      saved: failed.length > 0,
    });
    return failed.length > 0;
  }
}
