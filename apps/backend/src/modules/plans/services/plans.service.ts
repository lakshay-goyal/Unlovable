import { randomUUID } from 'node:crypto';

import { CODEGEN_REQUEST_QUEUE, CODEGEN_RESTORE_QUEUE, PLAN_REQUEST_QUEUE } from '@repo/config';
import {
  logPlanProcess,
  type CodeGenerationRequestJob,
  type CodeGenerationRestoreWorkerJob,
  type PlanRequestJob,
} from '@repo/config/plans';
import { redisJsonClient } from '@repo/config/redis';
import { db } from '@repo/db';
import { codeGeneration, promptPlan } from '@repo/db/schema';
import { and, desc, eq } from 'drizzle-orm';

import type {
  CreatePlanPayload,
  PlanCodeGenerationSummary,
  PromptPlanWithCodeGeneration,
  QueryMeaning,
  QueryValidationResult,
  TechStack,
  PlanMode,
  GeneratedPlan,
} from '@repo/types';
import { env } from '../../../config/env';
import { isStoredArtifactReady } from './artifact-storage.service';

export type CreateQueuedPlanOptions = {
  planId?: string;
  jobId?: string;
};

class PlanRepository {
  constructor(private readonly database = db) {}

  createPlan(userId: string, payload: CreatePlanPayload, options: CreateQueuedPlanOptions = {}) {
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

  getLatestCodeGenerationsForUser(userId: string) {
    return this.database
      .select()
      .from(codeGeneration)
      .where(eq(codeGeneration.userId, userId))
      .orderBy(desc(codeGeneration.createdAt));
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
      .where(and(eq(codeGeneration.userId, userId), eq(codeGeneration.id, codeGenerationId)))
      .limit(1);
  }

  getLatestCodeGenerationForPlan(userId: string, planId: string) {
    return this.database
      .select()
      .from(codeGeneration)
      .where(and(eq(codeGeneration.userId, userId), eq(codeGeneration.planId, planId)))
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

class PlanQueueService {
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

  async enqueueCodeGenerationRestore(job: CodeGenerationRestoreWorkerJob) {
    await this.enqueueJson(CODEGEN_RESTORE_QUEUE, job, {
      startEvent: 'backend.codegen.restore.redis.push.start',
      failureEvent: 'backend.codegen.restore.redis.push.failed',
      successEvent: 'backend.codegen.restore.redis.push.success',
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

const planRepository = new PlanRepository();
const planQueueService = new PlanQueueService();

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

function toPlanCodeGenerationSummary(record: {
  id: string;
  planId: string;
  status: string;
  artifactS3Key?: string | null;
  artifactXml?: string | null;
  files?: unknown;
}): PlanCodeGenerationSummary {
  return {
    id: record.id,
    status: record.status as PlanCodeGenerationSummary['status'],
    artifactS3Key: record.artifactS3Key,
    artifactReady: isStoredArtifactReady(record),
  };
}

export async function getPlansWithLatestCodeGeneration(
  userId: string
): Promise<PromptPlanWithCodeGeneration[]> {
  const [plans, codeGenerations] = await Promise.all([
    planRepository.getPlans(userId),
    planRepository.getLatestCodeGenerationsForUser(userId),
  ]);

  const latestByPlanId = new Map<string, PlanCodeGenerationSummary>();

  for (const record of codeGenerations) {
    if (latestByPlanId.has(record.planId)) {
      continue;
    }

    latestByPlanId.set(record.planId, toPlanCodeGenerationSummary(record));
  }

  return plans.map(
    (plan): PromptPlanWithCodeGeneration => ({
      id: plan.id,
      jobId: plan.jobId,
      userId: plan.userId,
      prompt: plan.prompt,
      techStack: plan.techStack as TechStack,
      mode: plan.mode as PlanMode,
      status: plan.status,
      workerId: plan.workerId,
      queryValidation: plan.queryValidation as QueryValidationResult | null,
      queryMeaning: plan.queryMeaning as QueryMeaning | null,
      generatedPlan: plan.generatedPlan as GeneratedPlan | null,
      errorMessage: plan.errorMessage,
      startedAt: plan.startedAt?.toISOString() ?? null,
      completedAt: plan.completedAt?.toISOString() ?? null,
      createdAt: plan.createdAt.toISOString(),
      updatedAt: plan.updatedAt.toISOString(),
      latestCodeGeneration: latestByPlanId.get(plan.id) ?? null,
    })
  );
}

export function getPlanById(userId: string, planId: string) {
  return planRepository.getPlanById(userId, planId);
}

export function getCodeGenerationById(userId: string, codeGenerationId: string) {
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

export function markCodeGenerationQueueFailed(codeGenerationId: string, message: string) {
  return planRepository.markCodeGenerationQueueFailed(codeGenerationId, message);
}

export function enqueuePlanRequest(job: PlanRequestJob) {
  return planQueueService.enqueuePlanRequest(job);
}

export function enqueueCodeGenerationRequest(job: CodeGenerationRequestJob) {
  return planQueueService.enqueueCodeGenerationRequest(job);
}

export function enqueueCodeGenerationRestore(job: CodeGenerationRestoreWorkerJob) {
  return planQueueService.enqueueCodeGenerationRestore(job);
}
