import { randomUUID } from 'node:crypto';

import { and, desc, eq } from 'drizzle-orm';

import { promptPlan } from '@repo/database/schema';

import type { CreatePlanPayload } from '@repo/shared-types';
import type {
  CreatePlanOptions,
  Database,
  PlanRepository,
  PlanRow,
} from '@repo/shared-types/backend/modules/plans/repositories/plans.repository';

export type {
  PlanRepository,
  PlanRow,
} from '@repo/shared-types/backend/modules/plans/repositories/plans.repository';

/** Every column of prompt_plan, named once so no query uses select(). */
const planColumns = {
  id: promptPlan.id,
  jobId: promptPlan.jobId,
  userId: promptPlan.userId,
  prompt: promptPlan.prompt,
  techStack: promptPlan.techStack,
  mode: promptPlan.mode,
  status: promptPlan.status,
  workerId: promptPlan.workerId,
  queryValidation: promptPlan.queryValidation,
  queryMeaning: promptPlan.queryMeaning,
  generatedPlan: promptPlan.generatedPlan,
  errorMessage: promptPlan.errorMessage,
  startedAt: promptPlan.startedAt,
  completedAt: promptPlan.completedAt,
  createdAt: promptPlan.createdAt,
  updatedAt: promptPlan.updatedAt,
};

/** The shared client, loaded on first use so importing this module needs no DATABASE_URL. */
async function defaultDatabase(): Promise<Database> {
  return (await import('@repo/database')).db;
}

export class PostgresPlanRepository implements PlanRepository {
  constructor(private readonly injectedDatabase?: Database) {}

  private async database(): Promise<Database> {
    return this.injectedDatabase ?? (await defaultDatabase());
  }

  async createPlan(
    userId: string,
    payload: CreatePlanPayload,
    options: CreatePlanOptions = {}
  ): Promise<PlanRow[]> {
    const database = await this.database();
    return database
      .insert(promptPlan)
      .values({
        id: options.planId ?? randomUUID(),
        jobId: options.jobId ?? null,
        userId,
        prompt: payload.prompt,
        techStack: payload.techStack,
        mode: payload.mode,
        // A plan with a job id goes to the plan worker; build mode keeps a 'saved' parent plan.
        status: options.jobId ? 'queued' : 'saved',
      })
      .returning(planColumns);
  }

  async markPlanQueueFailed(planId: string, message: string): Promise<void> {
    const database = await this.database();
    await database
      .update(promptPlan)
      .set({
        status: 'failed',
        errorMessage: message,
        completedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(promptPlan.id, planId));
  }

  async getLatestPlan(userId: string): Promise<PlanRow[]> {
    const database = await this.database();
    return database
      .select(planColumns)
      .from(promptPlan)
      .where(eq(promptPlan.userId, userId))
      .orderBy(desc(promptPlan.createdAt))
      .limit(1);
  }

  async getPlans(userId: string): Promise<PlanRow[]> {
    const database = await this.database();
    return database
      .select(planColumns)
      .from(promptPlan)
      .where(eq(promptPlan.userId, userId))
      .orderBy(desc(promptPlan.createdAt));
  }

  async getPlanById(userId: string, planId: string): Promise<PlanRow[]> {
    const database = await this.database();
    return database
      .select(planColumns)
      .from(promptPlan)
      .where(and(eq(promptPlan.userId, userId), eq(promptPlan.id, planId)))
      .limit(1);
  }
}

export const planRepository: PlanRepository = new PostgresPlanRepository();
