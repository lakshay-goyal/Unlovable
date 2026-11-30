import type { PromptPlan, PromptPlanWithCodeGeneration } from './plan.js';
import type { ApiResponse, StreamMetadata } from '../common/api.js';

export type PlanResponse = ApiResponse<{
  plan: PromptPlan | null;
  jobId?: string;
  planId?: string;
  stream?: StreamMetadata;
}>;

export type PlansResponse = ApiResponse<{
  plans: PromptPlanWithCodeGeneration[];
}>;
