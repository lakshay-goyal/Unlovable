import type { GeneratedCodeFile, GeneratedCodeAction } from './artifacts.js';
import type { CodeGenerationSandboxStatus } from './sandbox.js';
import type { TechStack } from '@repo/utils/constants/generation/app';

export type CodeGenerationStatus = 'queued' | 'assigned' | 'running' | 'completed' | 'failed';

export type CodeGeneration = {
  id: string;
  jobId?: string | null;
  planId: string;
  userId?: string;
  techStack?: TechStack | null;
  templateKind?: 'vite' | 'next' | null;
  status: string;
  workerId?: string | null;
  artifactXml?: string | null;
  artifactS3Key?: string | null;
  projectId?: string | null;
  turnId?: string | null;
  files?: GeneratedCodeFile[] | null;
  actions?: GeneratedCodeAction[] | null;
  sandboxStatus?: CodeGenerationSandboxStatus | null;
  sandboxId?: string | null;
  sandboxTemplate?: string | null;
  sandboxPreviewUrl?: string | null;
  sandboxPort?: number | null;
  sandboxErrorMessage?: string | null;
  errorMessage?: string | null;
  approvedAt?: string | null;
  startedAt?: string | null;
  sandboxStartedAt?: string | null;
  sandboxReadyAt?: string | null;
  completedAt?: string | null;
  createdAt: string;
  updatedAt?: string;
};
