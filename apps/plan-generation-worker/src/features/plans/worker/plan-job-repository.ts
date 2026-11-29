import { and, eq, inArray } from 'drizzle-orm';

import { promptPlan } from '@repo/database/schema';
import { PermanentJobFailure } from '@repo/durable-job-runtime';
import {
  logGenerationPipelineEvent,
  type GeneratedPlan,
  type PlanWorkerJob,
  type QueryMeaning,
  type QueryValidationResult,
} from '@repo/service-integrations/plans';

import type {
  PlanDatabase,
  PlanJobRepository,
  PlanRunningClaim,
} from '@repo/shared-types/plan-generation-worker/features/plans/worker/plan-job-repository';

/** Statuses a plan can still be started or failed from. */
const NOT_FINISHED_STATUSES = ['queued', 'assigned', 'running'];
const FINISHED_STATUSES = ['completed', 'failed'];

function jobLogFields(job: PlanWorkerJob) {
  return { jobId: job.jobId, planId: job.planId, workerId: job.workerId };
}

export class PostgresPlanJobRepository implements PlanJobRepository {
  // Taken as an argument (not defaulted to `db`) so importing this module needs no DATABASE_URL.
  constructor(private readonly database: PlanDatabase) {}

  async markPlanAsRunningIfStillWaiting(job: PlanWorkerJob): Promise<PlanRunningClaim> {
    logGenerationPipelineEvent('info', 'worker.db.mark_running.start', jobLogFields(job));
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
      logGenerationPipelineEvent('info', 'worker.db.mark_running.success', jobLogFields(job));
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
    logGenerationPipelineEvent('info', 'worker.db.query_validation.start', {
      ...jobLogFields(job),
      status: validation.status,
    });
    // running → running (stores the validation)
    const saved = await this.database
      .update(promptPlan)
      .set({ queryValidation: validation, updatedAt: new Date() })
      .where(and(eq(promptPlan.id, job.planId), eq(promptPlan.status, 'running')))
      .returning({ id: promptPlan.id });
    logGenerationPipelineEvent('info', 'worker.db.query_validation.success', {
      ...jobLogFields(job),
      saved: saved.length > 0,
    });
    return saved.length > 0;
  }

  async saveQueryMeaningWhileRunning(job: PlanWorkerJob, meaning: QueryMeaning): Promise<boolean> {
    logGenerationPipelineEvent('info', 'worker.db.query_meaning.start', jobLogFields(job));
    // running → running (stores the meaning)
    const saved = await this.database
      .update(promptPlan)
      .set({ queryMeaning: meaning, updatedAt: new Date() })
      .where(and(eq(promptPlan.id, job.planId), eq(promptPlan.status, 'running')))
      .returning({ id: promptPlan.id });
    logGenerationPipelineEvent('info', 'worker.db.query_meaning.success', {
      ...jobLogFields(job),
      saved: saved.length > 0,
    });
    return saved.length > 0;
  }

  async markPlanAsCompletedWhileRunning(job: PlanWorkerJob, plan: GeneratedPlan): Promise<boolean> {
    logGenerationPipelineEvent('info', 'worker.db.mark_completed.start', {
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
    logGenerationPipelineEvent('info', 'worker.db.mark_completed.success', {
      ...jobLogFields(job),
      saved: saved.length > 0,
    });
    return saved.length > 0;
  }

  async markPlanAsFailedIfNotFinished(input: {
    planId: string;
    message: string;
  }): Promise<boolean> {
    logGenerationPipelineEvent('warn', 'worker.db.mark_failed.start', {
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
    logGenerationPipelineEvent('warn', 'worker.db.mark_failed.success', {
      planId: input.planId,
      saved: failed.length > 0,
    });
    return failed.length > 0;
  }
}
