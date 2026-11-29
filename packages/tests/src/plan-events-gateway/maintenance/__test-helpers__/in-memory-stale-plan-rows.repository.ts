import type {
  FailedPlanRow,
  StalePlanRowsRepository,
} from '@repo/shared-types/plan-events-gateway/maintenance/stale-plan-rows.repository';

export type InMemoryPlan = {
  id: string;
  jobId: string | null;
  status: string;
  updatedAt: Date;
  errorMessage: string | null;
};

const ACTIVE_PLAN_STATUSES = new Set(['queued', 'assigned', 'running']);

/** Same conditional rule as the Postgres UPDATE … WHERE status IN (…) AND updated_at < cutoff RETURNING. */
export class InMemoryStalePlanRowsRepository implements StalePlanRowsRepository {
  readonly plans = new Map<string, InMemoryPlan>();
  private nextError: Error | null = null;

  addPlan(plan: Partial<InMemoryPlan> & Pick<InMemoryPlan, 'id' | 'status'>): void {
    this.plans.set(plan.id, {
      jobId: `job-${plan.id}`,
      updatedAt: new Date(0),
      errorMessage: null,
      ...plan,
    });
  }

  failNextCallWith(error: Error): void {
    this.nextError = error;
  }

  async failStalePlans(input: { updatedBefore: Date; message: string }): Promise<FailedPlanRow[]> {
    if (this.nextError) {
      const error = this.nextError;
      this.nextError = null;
      throw error;
    }
    const moved: FailedPlanRow[] = [];
    for (const plan of this.plans.values()) {
      if (!ACTIVE_PLAN_STATUSES.has(plan.status)) continue;
      if (plan.updatedAt.getTime() >= input.updatedBefore.getTime()) continue;
      plan.status = 'failed';
      plan.errorMessage = input.message;
      moved.push({ planId: plan.id, jobId: plan.jobId });
    }
    return moved;
  }
}
