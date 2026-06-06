import { randomUUID } from "node:crypto";

import {
  CODEGEN_REQUEST_QUEUE,
  PLAN_REQUEST_QUEUE,
  type CodeGenerationRequestJob,
  logPlanProcess,
  type PlanRequestJob,
  redisJsonClient,
} from "@repo/config";
import { db } from "@repo/db";
import { codeGeneration, promptPlan } from "@repo/db/schema";
import { and, desc, eq } from "drizzle-orm";

import type { CreatePlanPayload } from "../types/plans.types";
import { env } from "../../../config/env";

const queueClient = redisJsonClient(env.redisUrl);

export type CreateQueuedPlanOptions = {
  planId?: string;
  jobId?: string;
};

export function createPlan(
  userId: string,
  payload: CreatePlanPayload,
  options: CreateQueuedPlanOptions = {},
) {
  return db
    .insert(promptPlan)
    .values({
      id: options.planId ?? randomUUID(),
      jobId: options.jobId ?? null,
      userId,
      prompt: payload.prompt,
      techStack: payload.techStack,
      mode: payload.mode,
      status: options.jobId ? "queued" : "saved",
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

export async function enqueuePlanRequest(job: PlanRequestJob) {
  logPlanProcess("debug", "backend.redis.push.start", {
    jobId: job.jobId,
    planId: job.planId,
    queue: PLAN_REQUEST_QUEUE,
  });
  try {
    await queueClient.pushJson(PLAN_REQUEST_QUEUE, job);
  } catch (error) {
    logPlanProcess("error", "backend.redis.push.failed", {
      jobId: job.jobId,
      planId: job.planId,
      queue: PLAN_REQUEST_QUEUE,
      error: error instanceof Error ? error.message : "Unknown Redis error",
    });
    queueClient.disconnect();
    throw error;
  }
  logPlanProcess("debug", "backend.redis.push.success", {
    jobId: job.jobId,
    planId: job.planId,
    queue: PLAN_REQUEST_QUEUE,
  });
}

export function markPlanQueueFailed(planId: string, message: string) {
  return db
    .update(promptPlan)
    .set({
      status: "failed",
      errorMessage: message,
      completedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(promptPlan.id, planId));
}

export function getLatestPlan(userId: string) {
  return db
    .select()
    .from(promptPlan)
    .where(eq(promptPlan.userId, userId))
    .orderBy(desc(promptPlan.createdAt))
    .limit(1);
}

export function getPlans(userId: string) {
  return db
    .select()
    .from(promptPlan)
    .where(eq(promptPlan.userId, userId))
    .orderBy(desc(promptPlan.createdAt));
}

export function getPlanById(userId: string, planId: string) {
  return db
    .select()
    .from(promptPlan)
    .where(and(eq(promptPlan.userId, userId), eq(promptPlan.id, planId)))
    .limit(1);
}

export function getCodeGenerationById(userId: string, codeGenerationId: string) {
  return db
    .select()
    .from(codeGeneration)
    .where(
      and(eq(codeGeneration.userId, userId), eq(codeGeneration.id, codeGenerationId)),
    )
    .limit(1);
}

export function getLatestCodeGenerationForPlan(userId: string, planId: string) {
  return db
    .select()
    .from(codeGeneration)
    .where(and(eq(codeGeneration.userId, userId), eq(codeGeneration.planId, planId)))
    .orderBy(desc(codeGeneration.createdAt))
    .limit(1);
}

export function createCodeGeneration(
  userId: string,
  planId: string,
  options: {
    codeGenerationId?: string;
    jobId?: string;
  } = {},
) {
  return db
    .insert(codeGeneration)
    .values({
      id: options.codeGenerationId ?? randomUUID(),
      jobId: options.jobId ?? null,
      planId,
      userId,
      status: "queued",
      approvedAt: new Date(),
    })
    .returning();
}

export async function enqueueCodeGenerationRequest(
  job: CodeGenerationRequestJob,
) {
  logPlanProcess("debug", "backend.codegen.redis.push.start", {
    jobId: job.jobId,
    planId: job.planId,
    codeGenerationId: job.codeGenerationId,
    queue: CODEGEN_REQUEST_QUEUE,
  });
  try {
    await queueClient.pushJson(CODEGEN_REQUEST_QUEUE, job);
  } catch (error) {
    logPlanProcess("error", "backend.codegen.redis.push.failed", {
      jobId: job.jobId,
      planId: job.planId,
      codeGenerationId: job.codeGenerationId,
      queue: CODEGEN_REQUEST_QUEUE,
      error: error instanceof Error ? error.message : "Unknown Redis error",
    });
    queueClient.disconnect();
    throw error;
  }
  logPlanProcess("debug", "backend.codegen.redis.push.success", {
    jobId: job.jobId,
    planId: job.planId,
    codeGenerationId: job.codeGenerationId,
    queue: CODEGEN_REQUEST_QUEUE,
  });
}

export function markCodeGenerationQueueFailed(
  codeGenerationId: string,
  message: string,
) {
  return db
    .update(codeGeneration)
    .set({
      status: "failed",
      errorMessage: message,
      completedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(codeGeneration.id, codeGenerationId));
}
