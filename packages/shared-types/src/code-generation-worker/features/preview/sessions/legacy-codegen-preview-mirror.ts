import type { CodeGenerationSandboxStatus } from '../../../../index';

export type LegacyRow = { id: string; jobId: string | null; planId: string };

export interface LegacyCodegenPreviewMirrorContract {
  mirrorSandboxStatus(input: {
    projectId: string;
    workerName: string;
    status: CodeGenerationSandboxStatus;
    message: string;
    sandboxId: string | null;
    templateAlias: string | null;
    port: number | null;
  }): Promise<void>;
  mirrorSandboxReady(input: {
    projectId: string;
    workerName: string;
    sandboxId: string;
    templateAlias: string;
    previewUrl: string;
    port: number;
    note?: string;
  }): Promise<void>;
  mirrorSandboxError(input: {
    projectId: string;
    workerName: string;
    sandboxId: string | null;
    templateAlias: string | null;
    message: string;
  }): Promise<void>;
}
