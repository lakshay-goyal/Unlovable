import type { db as defaultDatabase } from '@repo/database';

export interface CreateJobRepository {
  markCodeGenerationAsRunning(input: {
    codeGenerationId: string;
    workerName: string;
  }): Promise<boolean>;
  markCodeGenerationAsCompleted(codeGenerationId: string): Promise<boolean>;
  markCodeGenerationAsFailed(input: {
    codeGenerationId: string;
    message: string;
  }): Promise<boolean>;
  markCodeGenerationSandboxAsUnsupported(input: {
    codeGenerationId: string;
    message: string;
  }): Promise<void>;
}
export type Database = typeof defaultDatabase;
