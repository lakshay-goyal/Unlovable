import type { QueryMeaning } from '../plans/analysis.js';
import type { GeneratedPlan } from '../plans/generated-plan.js';
import type { TechStack, PlanMode } from '@repo/utils/constants/generation/app';

export type CodeGenerationRequestJob = {
  jobId: string;
  codeGenerationId: string;
  planId: string;
  userId: string;
  prompt: string;
  techStack: TechStack;
  mode: PlanMode;
  generatedPlan: GeneratedPlan;
  queryMeaning?: QueryMeaning | null;
  createdAt: string;
};

export type CodeGenerationWorkerJob = CodeGenerationRequestJob & {
  workerId: string;
  assignedAt: string;
};
