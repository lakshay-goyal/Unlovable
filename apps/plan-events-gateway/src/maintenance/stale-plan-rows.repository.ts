import { and, inArray, lt } from 'drizzle-orm';

import { promptPlan } from '@repo/database/schema';

import type {
  Database,
  FailedPlanRow,
  StalePlanRowsRepository,
} from '@repo/shared-types/plan-events-gateway/maintenance/stale-plan-rows.repository';

/**
 * Database write for the plan reaper.
 *
 * One conditional `UPDATE … WHERE status IN (…) AND updated_at < cutoff RETURNING`:
 * a plan moves only if it is still active and old at the moment of the update.
 * That makes the reaper safe on two orchestrator replicas, and a plan the worker
 * finished a moment earlier is never touched (no row returned, no event).
 * Used by `stale-plan-reaper.ts`.
 */

/** A plan is still in progress while it is in one of these statuses. */
const ACTIVE_PLAN_STATUSES = ['queued', 'assigned', 'running'];

/** The shared client, loaded on first use so importing this module needs no DATABASE_URL. */
async function loadSharedDatabase(): Promise<Database> {
  return (await import('@repo/database')).db;
}

export class PostgresStalePlanRowsRepository implements StalePlanRowsRepository {
  /** Production leaves `database` out (the shared `@repo/database` client); tests pass their own. */
  constructor(private readonly database?: Database) {}

  /** Fails active plans (queued/assigned/running) last written before `updatedBefore`. */
  async failStalePlans(input: { updatedBefore: Date; message: string }): Promise<FailedPlanRow[]> {
    const now = new Date();
    const database = this.database ?? (await loadSharedDatabase());
    return database
      .update(promptPlan)
      .set({ status: 'failed', errorMessage: input.message, completedAt: now, updatedAt: now })
      .where(
        and(
          inArray(promptPlan.status, ACTIVE_PLAN_STATUSES),
          lt(promptPlan.updatedAt, input.updatedBefore)
        )
      )
      .returning({ planId: promptPlan.id, jobId: promptPlan.jobId });
  }
}
