import type { TechStack, PlanMode } from '@repo/utils/constants/generation/app';

export type BuildMode = PlanMode;

export type CreatePlanInput = {
  prompt: string;
  techStack: TechStack;
  mode: PlanMode;
};

export type CreatePlanPayload = CreatePlanInput;

export type PromptDraft = CreatePlanInput;
