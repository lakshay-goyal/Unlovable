import type { db } from '@repo/database';
import type { codeGeneration } from '@repo/database/schema';

/** One row of the plans-history list: ids and flags only, never the XML or jsonb bodies. */
export type CodeGenerationHistoryRow = {
  id: string;
  planId: string;
  status: string;
  artifactS3Key: string | null;
  projectId: string | null;
  hasArtifactXml: boolean;
  hasFiles: boolean;
};

export type CodeGenerationDetailRow = typeof codeGeneration.$inferSelect;

export interface CodeGenerationsRepository {
  /** Newest first. */
  listCodeGenerationHistoryForUser(userId: string): Promise<CodeGenerationHistoryRow[]>;
  findCodeGenerationForUser(input: {
    userId: string;
    codeGenerationId: string;
  }): Promise<CodeGenerationDetailRow | null>;
  findLatestCodeGenerationForPlan(input: {
    userId: string;
    planId: string;
  }): Promise<CodeGenerationDetailRow | null>;
  markCodeGenerationAsQueueFailed(input: {
    codeGenerationId: string;
    message: string;
  }): Promise<void>;
}
export type Database = typeof db;
