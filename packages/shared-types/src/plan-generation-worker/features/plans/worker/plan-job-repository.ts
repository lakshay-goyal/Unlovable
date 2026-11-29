import type {
  GeneratedPlan,
  PlanWorkerJob,
  QueryMeaning,
  QueryValidationResult,
} from '../../../../index';
import type { db } from '@repo/database';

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
export type PlanDatabase = typeof db;
