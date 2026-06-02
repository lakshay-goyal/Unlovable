import { randomUUID } from "node:crypto";

import { db } from "@repo/db";
import { promptPlan } from "@repo/db/schema";
import { and, desc, eq } from "drizzle-orm";

import type { CreatePlanPayload } from "../types/plans.types";

export function createPlan(userId: string, payload: CreatePlanPayload) {
  return db
    .insert(promptPlan)
    .values({
      id: randomUUID(),
      userId,
      prompt: payload.prompt,
      techStack: payload.techStack,
      mode: payload.mode,
    })
    .returning({
      id: promptPlan.id,
      prompt: promptPlan.prompt,
      techStack: promptPlan.techStack,
      mode: promptPlan.mode,
      createdAt: promptPlan.createdAt,
    });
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
