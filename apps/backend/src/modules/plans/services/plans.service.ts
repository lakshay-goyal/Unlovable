import { randomUUID } from 'node:crypto';

import {
  CODEGEN_REQUEST_QUEUE,
  PLAN_REQUEST_QUEUE,
  type CodeGenerationRequestJob,
  logPlanProcess,
  type PlanRequestJob,
  redisJsonClient,
} from '@repo/config';
import { db } from '@repo/db';
import { codeGeneration, promptPlan } from '@repo/db/schema';
import { and, desc, eq } from 'drizzle-orm';

import type { CreatePlanPayload } from '@repo/types';
import { env } from '../../../config/env';

export type CreateQueuedPlanOptions = {
  planId?: string;
  jobId?: string;
};

export class PlanRepository {
  constructor(private readonly database = db) {}

  createPlan(
    userId: string,
    payload: CreatePlanPayload,
    options: CreateQueuedPlanOptions = {}
  ) {
    return this.database
      .insert(promptPlan)
      .values({
        id: options.planId ?? randomUUID(),
        jobId: options.jobId ?? null,
        userId,
        prompt: payload.prompt,
        techStack: payload.techStack,
        mode: payload.mode,
        status: options.jobId ? 'queued' : 'saved',
      })
      .returning({
        id: promptPlan.id,
        jobId: promptPlan.jobId,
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
      });
  }

  markPlanQueueFailed(planId: string, message: string) {
    return this.database
      .update(promptPlan)
      .set({
        status: 'failed',
        errorMessage: message,
        completedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(promptPlan.id, planId));
  }

  getLatestPlan(userId: string) {
    return this.database
      .select()
      .from(promptPlan)
      .where(eq(promptPlan.userId, userId))
      .orderBy(desc(promptPlan.createdAt))
      .limit(1);
  }

  getPlans(userId: string) {
    return this.database
      .select()
      .from(promptPlan)
      .where(eq(promptPlan.userId, userId))
      .orderBy(desc(promptPlan.createdAt));
  }

  getPlanById(userId: string, planId: string) {
    return this.database
      .select()
      .from(promptPlan)
      .where(and(eq(promptPlan.userId, userId), eq(promptPlan.id, planId)))
      .limit(1);
  }

  getCodeGenerationById(userId: string, codeGenerationId: string) {
    return this.database
      .select()
      .from(codeGeneration)
      .where(
        and(
          eq(codeGeneration.userId, userId),
          eq(codeGeneration.id, codeGenerationId)
        )
      )
      .limit(1);
  }

  getLatestCodeGenerationForPlan(userId: string, planId: string) {
    return this.database
      .select()
      .from(codeGeneration)
      .where(
        and(
          eq(codeGeneration.userId, userId),
          eq(codeGeneration.planId, planId)
        )
      )
      .orderBy(desc(codeGeneration.createdAt))
      .limit(1);
  }

  createCodeGeneration(
    userId: string,
    planId: string,
    options: {
      codeGenerationId?: string;
      jobId?: string;
    } = {}
  ) {
    return this.database
      .insert(codeGeneration)
      .values({
        id: options.codeGenerationId ?? randomUUID(),
        jobId: options.jobId ?? null,
        planId,
        userId,
        status: 'queued',
        approvedAt: new Date(),
      })
      .returning();
  }

  markCodeGenerationQueueFailed(codeGenerationId: string, message: string) {
    return this.database
      .update(codeGeneration)
      .set({
        status: 'failed',
        errorMessage: message,
        completedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(codeGeneration.id, codeGenerationId));
  }
}

export class PlanQueueService {
  constructor(private readonly queueClient = redisJsonClient(env.redisUrl)) {}

  async enqueuePlanRequest(job: PlanRequestJob) {
    await this.enqueueJson(PLAN_REQUEST_QUEUE, job, {
      startEvent: 'backend.redis.push.start',
      failureEvent: 'backend.redis.push.failed',
      successEvent: 'backend.redis.push.success',
      fields: {
        jobId: job.jobId,
        planId: job.planId,
      },
    });
  }

  async enqueueCodeGenerationRequest(job: CodeGenerationRequestJob) {
    await this.enqueueJson(CODEGEN_REQUEST_QUEUE, job, {
      startEvent: 'backend.codegen.redis.push.start',
      failureEvent: 'backend.codegen.redis.push.failed',
      successEvent: 'backend.codegen.redis.push.success',
      fields: {
        jobId: job.jobId,
        planId: job.planId,
        codeGenerationId: job.codeGenerationId,
      },
    });
  }

  private async enqueueJson<TJob>(
    queue: string,
    job: TJob,
    logContext: {
      startEvent: string;
      failureEvent: string;
      successEvent: string;
      fields: Record<string, string>;
    }
  ) {
    logPlanProcess('debug', logContext.startEvent, {
      ...logContext.fields,
      queue,
    });
    try {
      await this.queueClient.pushJson(queue, job);
    } catch (error) {
      logPlanProcess('error', logContext.failureEvent, {
        ...logContext.fields,
        queue,
        error: error instanceof Error ? error.message : 'Unknown Redis error',
      });
      this.queueClient.disconnect();
      throw error;
    }
    logPlanProcess('debug', logContext.successEvent, {
      ...logContext.fields,
      queue,
    });
  }
}

export const planRepository = new PlanRepository();
export const planQueueService = new PlanQueueService();

export function createPlan(
  userId: string,
  payload: CreatePlanPayload,
  options: CreateQueuedPlanOptions = {}
) {
  return planRepository.createPlan(userId, payload, options);
}

export function markPlanQueueFailed(planId: string, message: string) {
  return planRepository.markPlanQueueFailed(planId, message);
}

export function getLatestPlan(userId: string) {
  return planRepository.getLatestPlan(userId);
}

export function getPlans(userId: string) {
  return planRepository.getPlans(userId);
}

export function getPlanById(userId: string, planId: string) {
  return planRepository.getPlanById(userId, planId);
}

export function getCodeGenerationById(
  userId: string,
  codeGenerationId: string
) {
  return planRepository.getCodeGenerationById(userId, codeGenerationId);
}

export function getLatestCodeGenerationForPlan(userId: string, planId: string) {
  return planRepository.getLatestCodeGenerationForPlan(userId, planId);
}

export function createCodeGeneration(
  userId: string,
  planId: string,
  options: {
    codeGenerationId?: string;
    jobId?: string;
  } = {}
) {
  return planRepository.createCodeGeneration(userId, planId, options);
}

export function markCodeGenerationQueueFailed(
  codeGenerationId: string,
  message: string
) {
  return planRepository.markCodeGenerationQueueFailed(
    codeGenerationId,
    message
  );
}

export function enqueuePlanRequest(job: PlanRequestJob) {
  return planQueueService.enqueuePlanRequest(job);
}

export function enqueueCodeGenerationRequest(job: CodeGenerationRequestJob) {
  return planQueueService.enqueueCodeGenerationRequest(job);
}
