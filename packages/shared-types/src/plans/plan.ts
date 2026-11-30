import type { QueryValidationResult, QueryMeaning } from './analysis.js';
import type { GeneratedPlan } from './generated-plan.js';
import type { CodeGenerationStatus } from '../code-generation/code-generation.js';
import type { TechStack, PlanMode } from '@repo/utils/constants/generation/app';

export type PromptPlan = {
  id: string;
  jobId?: string | null;
  userId?: string;
  prompt: string;
  techStack: TechStack;
  mode: PlanMode;
  status?: string;
  workerId?: string | null;
  queryValidation?: QueryValidationResult | null;
  queryMeaning?: QueryMeaning | null;
  generatedPlan?: GeneratedPlan | null;
  errorMessage?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  createdAt: string;
  updatedAt?: string;
};

export type PlanCodeGenerationSummary = {
  id: string;
  status: CodeGenerationStatus;
  artifactS3Key?: string | null;
  artifactReady: boolean;
  projectId?: string | null;
};

export type PromptPlanWithCodeGeneration = PromptPlan & {
  latestCodeGeneration?: PlanCodeGenerationSummary | null;
};
