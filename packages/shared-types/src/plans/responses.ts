import type { PromptPlan, PromptPlanWithCodeGeneration } from './plan.js';
import type { CodeGeneration } from '../code-generation/code-generation.js';
import type { CodeGenerationSandboxControl } from '../code-generation/sandbox.js';
import type { ApiResponse, StreamMetadata } from '../common/api.js';

export type PlanResponse = ApiResponse<{
  plan: PromptPlan | null;
  jobId?: string;
  planId?: string;
  stream?: StreamMetadata;
}>;

// POST /api/plans: plan mode answers with `plan`; build mode skips the plan and answers
// with the queued `codeGeneration` (its `jobId`/`stream` belong to the code generation).
export type PlanCreationResponse = ApiResponse<{
  plan?: PromptPlan | null;
  planId?: string;
  codeGeneration?: CodeGeneration | null;
  sandboxControl?: CodeGenerationSandboxControl | null;
  jobId?: string;
  stream?: StreamMetadata;
}>;

export type PlansResponse = ApiResponse<{
  plans: PromptPlanWithCodeGeneration[];
}>;
