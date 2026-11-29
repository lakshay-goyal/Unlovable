import type {
  GeneratedPlan,
  PlanWorkerJob,
  QueryMeaning,
  QueryValidationResult,
} from '@repo/service-integrations/plans';
import type {
  PlanJobRepository,
  PlanRunningClaim,
} from '@repo/shared-types/plan-generation-worker/features/plans/worker/plan-job-repository';

/**
 * Test double for the Postgres plan repository (spec 15, change 13). It keeps one row per plan in a
 * Map and applies the same forward-only status rules as the SQL in the spec's Contracts section.
 * Lives under `__tests__/` so the TDD path guard treats it as test code.
 */
export type InMemoryPlanStatus =
  | 'saved'
  | 'queued'
  | 'assigned'
  | 'running'
  | 'completed'
  | 'failed';

export type InMemoryPlanRow = {
  status: InMemoryPlanStatus;
  workerId: string | null;
  queryValidation: QueryValidationResult | null;
  queryMeaning: QueryMeaning | null;
  generatedPlan: GeneratedPlan | null;
  errorMessage: string | null;
};

const CLAIMABLE_STATUSES: InMemoryPlanStatus[] = ['queued', 'assigned', 'running'];

export class InMemoryPlanJobRepository implements PlanJobRepository {
  readonly rows = new Map<string, InMemoryPlanRow>();
  /** Every job passed to `markPlanAsRunningIfStillWaiting`, in call order. */
  readonly claimedJobs: PlanWorkerJob[] = [];
  /** Set to make the claim fail the way an unreachable Postgres would. */
  claimError: Error | null = null;
  /** Set to make `markPlanAsFailedIfNotFinished` fail the way an unreachable Postgres would. */
  markFailedError: Error | null = null;
  /** Set to make `markPlanAsCompletedWhileRunning` fail the way a dropped Postgres connection would. */
  markCompletedError: Error | null = null;

  seedPlan(planId: string, status: InMemoryPlanStatus): void {
    this.rows.set(planId, {
      status,
      workerId: null,
      queryValidation: null,
      queryMeaning: null,
      generatedPlan: null,
      errorMessage: null,
    });
  }

  row(planId: string): InMemoryPlanRow | undefined {
    const row = this.rows.get(planId);
    return row ? { ...row } : undefined;
  }

  /** Simulates another process (e.g. the spec 16 reaper) changing the row mid-job. */
  forceStatus(planId: string, status: InMemoryPlanStatus): void {
    const row = this.rows.get(planId);
    if (row) row.status = status;
  }

  async markPlanAsRunningIfStillWaiting(job: PlanWorkerJob): Promise<PlanRunningClaim> {
    if (this.claimError) throw this.claimError;
    this.claimedJobs.push(job);
    const row = this.rows.get(job.planId);
    if (!row) return 'missing';
    if (!CLAIMABLE_STATUSES.includes(row.status)) return 'already_finished';
    row.status = 'running';
    row.workerId = job.workerId;
    return 'started';
  }

  async saveQueryValidationWhileRunning(
    job: PlanWorkerJob,
    validation: QueryValidationResult
  ): Promise<boolean> {
    const row = this.runningRow(job.planId);
    if (!row) return false;
    row.queryValidation = validation;
    return true;
  }

  async saveQueryMeaningWhileRunning(job: PlanWorkerJob, meaning: QueryMeaning): Promise<boolean> {
    const row = this.runningRow(job.planId);
    if (!row) return false;
    row.queryMeaning = meaning;
    return true;
  }

  async markPlanAsCompletedWhileRunning(job: PlanWorkerJob, plan: GeneratedPlan): Promise<boolean> {
    if (this.markCompletedError) throw this.markCompletedError;
    const row = this.runningRow(job.planId);
    if (!row) return false;
    row.status = 'completed';
    row.generatedPlan = plan;
    return true;
  }

  async markPlanAsFailedIfNotFinished(input: {
    planId: string;
    message: string;
  }): Promise<boolean> {
    if (this.markFailedError) throw this.markFailedError;
    const row = this.rows.get(input.planId);
    if (!row || !CLAIMABLE_STATUSES.includes(row.status)) return false;
    row.status = 'failed';
    row.errorMessage = input.message;
    return true;
  }

  private runningRow(planId: string): InMemoryPlanRow | undefined {
    const row = this.rows.get(planId);
    return row?.status === 'running' ? row : undefined;
  }
}
