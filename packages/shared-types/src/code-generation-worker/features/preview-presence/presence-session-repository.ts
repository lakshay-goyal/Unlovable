import type { CodeGenerationSandboxStatus } from '../../../index';
import type { db as defaultDatabase } from '@repo/database';

export type ActivePreviewSessionStatus = 'creating' | 'ready' | 'paused';

export type PresenceSessionRow = {
  id: string;
  projectId: string;
  userId: string;
  revisionId: string | null;
  sandboxId: string;
  status: ActivePreviewSessionStatus;
  lastHeartbeatAt: Date | null;
  readyAt: Date | null;
  pausedAt: Date | null;
  updatedAt: Date;
};

export type ControlledCodeGenerationRow = {
  id: string;
  userId: string;
  planId: string;
  jobId: string | null;
  projectId: string | null;
  sandboxId: string | null;
  sandboxStatus: string | null;
};

export type TouchedPreviewSession = {
  id: string;
  status: ActivePreviewSessionStatus;
  sandboxId: string | null;
  revisionId: string | null;
};

export type ActivePreviewSessionSummary = {
  id: string;
  sandboxId: string | null;
  revisionId?: string | null;
};

export interface PresenceSessionRepository {
  listSessionsWithSandbox(limit: number): Promise<PresenceSessionRow[]>;
  markPreviewSessionPaused(input: { sessionId: string; pausedAt: Date }): Promise<boolean>;
  markPreviewSessionStopped(input: { sessionId: string; endedAt: Date }): Promise<boolean>;
  touchActivePreviewSessionHeartbeat(input: {
    projectId: string;
    now: Date;
  }): Promise<TouchedPreviewSession | null>;
  /** `revisionId` is optional so older fakes still fit; Postgres always returns it (spec 09 Q4). */
  findActivePreviewSessionForProject(
    projectId: string
  ): Promise<ActivePreviewSessionSummary | null>;
  findProjectHeadRevision(
    projectId: string
  ): Promise<{ userId: string; headRevisionId: string | null } | null>;
  findCodeGenerationForControlToken(
    codeGenerationId: string
  ): Promise<ControlledCodeGenerationRow | null>;
  findLatestCodeGenerationForProject(
    projectId: string
  ): Promise<{ id: string; jobId: string | null; planId: string } | null>;
  updateLegacyCodeGenerationSandboxState(input: {
    codeGenerationId: string;
    status?: CodeGenerationSandboxStatus;
    errorMessage?: string | null;
  }): Promise<void>;
}
export type Database = typeof defaultDatabase;
