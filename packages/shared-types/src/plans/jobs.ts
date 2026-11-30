import type { TechStack, PlanMode } from '@repo/utils/constants/generation/app';

type PlanRequestJob = {
  jobId: string;
  planId: string;
  userId: string;
  prompt: string;
  techStack: TechStack;
  mode: PlanMode;
  createdAt: string;
};

export type PlanWorkerJob = PlanRequestJob & {
  workerId: string;
  assignedAt: string;
};
