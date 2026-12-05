import type { CodeGenerationSandboxStatus } from '../../../../index';
import type { db as defaultDatabase } from '@repo/database';
import type { previewSession } from '@repo/database/schema';

export type PreviewSessionRecord = typeof previewSession.$inferSelect;

export interface PreviewSessionRepository {
  findActivePreviewSessionForProject(projectId: string): Promise<PreviewSessionRecord | null>;
  insertCreatingPreviewSession(input: {
    projectId: string;
    userId: string;
    templateAlias: string;
    now: Date;
  }): Promise<PreviewSessionRecord>;
  /** Attaches the sandbox to a still-active session; false when the session was closed meanwhile. */
  setPreviewSessionSandboxId(input: {
    sessionId: string;
    sandboxId: string;
    now: Date;
  }): Promise<boolean>;
  markPreviewSessionReady(input: {
    sessionId: string;
    revisionId: string;
    previewUrl: string;
    port: number;
    packageJsonSha256: string | null;
    readyAt: Date;
    /** Set when the server answered with errors (verdict `up`), so the next ensure restarts it. */
    errorMessage?: string | null;
  }): Promise<void>;
  markPreviewSessionStopped(input: { sessionId: string; endedAt: Date }): Promise<void>;
  markPreviewSessionFailed(input: {
    sessionId: string;
    errorMessage: string;
    endedAt: Date;
  }): Promise<void>;
  updateRevisionBuildStatus(input: {
    revisionId: string;
    buildStatus: 'passing' | 'failing';
  }): Promise<void>;
  findLatestCodeGenerationForProject(
    projectId: string
  ): Promise<{ id: string; jobId: string | null; planId: string } | null>;
  updateLegacyCodeGenerationSandboxColumns(input: {
    codeGenerationId: string;
    status: CodeGenerationSandboxStatus;
    sandboxId: string | null;
    templateAlias: string | null;
    previewUrl?: string | null;
    port?: number | null;
    errorMessage?: string | null;
    readyAt?: Date | null;
    now: Date;
  }): Promise<void>;
}
export type Database = typeof defaultDatabase;
