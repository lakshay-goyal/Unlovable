import type { db } from '@repo/db';

export type FailedPlanRow = { planId: string; jobId: string | null };

export interface StalePlanRowsRepository {
  failStalePlans(input: { updatedBefore: Date; message: string }): Promise<FailedPlanRow[]>;
}
export type Database = Pick<typeof db, 'update'>;
