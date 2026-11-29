import { createPlanStreamToken, withoutComponentSources } from '@repo/config/plans';
import type {
  GeneratedPlan,
  PlanCodeGenerationSummary,
  PlanMode,
  PromptPlanWithCodeGeneration,
  QueryMeaning,
  QueryValidationResult,
  StreamMetadata,
  TechStack,
} from '@repo/types';

import { codeGenerationsRepository } from '../repositories/code-generations.repository';
import { planRepository, type PlanRow } from '../repositories/plans.repository';
import { isStoredArtifactReady } from './artifact-storage.service';
import { planStreamUrlService } from './stream-url.service';
import type { CodeGenerationHistoryRow } from '@repo/types/backend/modules/plans/repositories/code-generations.repository';

// Plan reads for GET /api/plans, /api/plans/latest and /api/plans/:id. Repositories live in
// ../repositories; this file only maps their rows to today's response bodies.

export type PlanReadResult = { plan: PlanRow | null; stream: StreamMetadata | undefined };

function isActivePlanStatus(status?: string | null) {
  return status === 'queued' || status === 'assigned' || status === 'running';
}

/** A fresh WebSocket token for a plan the worker is still generating; none otherwise. */
function createActivePlanStream(userId: string, plan: PlanRow | undefined) {
  if (!plan?.jobId || !isActivePlanStatus(plan.status)) {
    return undefined;
  }

  const { token, expiresAt } = createPlanStreamToken({
    jobId: plan.jobId,
    planId: plan.id,
    userId,
  });

  return {
    url: planStreamUrlService.getPlanStreamUrl(plan.jobId, token),
    token,
    expiresAt,
  };
}

/**
 * The plan row as a client sees it: the stored plan keeps each component's full source for codegen,
 * but responses only carry the metadata and excerpt.
 */
export function toClientPlanRow(plan: PlanRow): PlanRow {
  if (!plan.generatedPlan) return plan;
  return {
    ...plan,
    generatedPlan: withoutComponentSources(plan.generatedPlan as GeneratedPlan),
  };
}

function toPlanCodeGenerationSummary(record: CodeGenerationHistoryRow): PlanCodeGenerationSummary {
  return {
    id: record.id,
    status: record.status as PlanCodeGenerationSummary['status'],
    artifactS3Key: record.artifactS3Key,
    artifactReady: isStoredArtifactReady(record),
  };
}

export async function getLatestPlanForUser(userId: string): Promise<PlanReadResult> {
  const [plan] = await planRepository.getLatestPlan(userId);
  return {
    plan: plan ? toClientPlanRow(plan) : null,
    stream: createActivePlanStream(userId, plan),
  };
}

export async function getPlanForUser(userId: string, planId: string): Promise<PlanReadResult> {
  const [plan] = await planRepository.getPlanById(userId, planId);
  return {
    plan: plan ? toClientPlanRow(plan) : null,
    stream: createActivePlanStream(userId, plan),
  };
}

export async function getPlansWithLatestCodeGeneration(
  userId: string
): Promise<PromptPlanWithCodeGeneration[]> {
  const [plans, codeGenerations] = await Promise.all([
    planRepository.getPlans(userId),
    codeGenerationsRepository.listCodeGenerationHistoryForUser(userId),
  ]);

  // History is newest first, so the first row seen for a plan is its latest generation.
  const latestByPlanId = new Map<string, PlanCodeGenerationSummary>();
  for (const record of codeGenerations) {
    if (!latestByPlanId.has(record.planId)) {
      latestByPlanId.set(record.planId, toPlanCodeGenerationSummary(record));
    }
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
      generatedPlan: plan.generatedPlan
        ? withoutComponentSources(plan.generatedPlan as GeneratedPlan)
        : null,
      errorMessage: plan.errorMessage,
      startedAt: plan.startedAt?.toISOString() ?? null,
      completedAt: plan.completedAt?.toISOString() ?? null,
      createdAt: plan.createdAt.toISOString(),
      updatedAt: plan.updatedAt.toISOString(),
      latestCodeGeneration: latestByPlanId.get(plan.id) ?? null,
    })
  );
}
