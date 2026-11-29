import type { CreatePlanPayload } from '../../../../index';
import type { db } from '@repo/database';
import type { promptPlan } from '@repo/database/schema';

export type CreatePlanOptions = {
  planId?: string;
  jobId?: string;
};

export type PlanRow = typeof promptPlan.$inferSelect;

export interface PlanRepository {
  createPlan(
    userId: string,
    payload: CreatePlanPayload,
    options?: CreatePlanOptions
  ): Promise<PlanRow[]>;
  markPlanQueueFailed(planId: string, message: string): Promise<void>;
  getLatestPlan(userId: string): Promise<PlanRow[]>;
  getPlans(userId: string): Promise<PlanRow[]>;
  getPlanById(userId: string, planId: string): Promise<PlanRow[]>;
}
export type Database = typeof db;
