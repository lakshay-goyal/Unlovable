/**
 * Postgres reads and conditional writes for preview presence (spec 09).
 * Used by the keep-alive sweeper and the sandbox control server. Every status change is one
 * conditional UPDATE, so two replicas sweeping at once never both move a session.
 */
import type { db as defaultDatabase } from '@repo/db';
import { codeGeneration, previewSession, project } from '@repo/db/schema';
import type { CodeGenerationSandboxStatus } from '@repo/types';
import { and, desc, eq, inArray, isNotNull } from 'drizzle-orm';

type Database = typeof defaultDatabase;
type ActivePreviewSessionStatus = 'creating' | 'ready' | 'paused';

const ACTIVE_PREVIEW_SESSION_STATUSES: ActivePreviewSessionStatus[] = [
  'creating',
  'ready',
  'paused',
];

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

const isActivePreviewSession = inArray(previewSession.status, ACTIVE_PREVIEW_SESSION_STATUSES);

export class PostgresPresenceSessionRepository implements PresenceSessionRepository {
  /** Without an argument the shared `@repo/db` client is loaded on first use, so importing this module needs no DATABASE_URL. */
  constructor(private readonly injectedDatabase?: Database) {}

  private async getDatabase(): Promise<Database> {
    return this.injectedDatabase ?? (await import('@repo/db')).db;
  }

  async listSessionsWithSandbox(limit: number): Promise<PresenceSessionRow[]> {
    const rows = await (
      await this.getDatabase()
    )
      .select({
        id: previewSession.id,
        projectId: previewSession.projectId,
        userId: previewSession.userId,
        revisionId: previewSession.revisionId,
        sandboxId: previewSession.sandboxId,
        status: previewSession.status,
        lastHeartbeatAt: previewSession.lastHeartbeatAt,
        readyAt: previewSession.readyAt,
        pausedAt: previewSession.pausedAt,
        updatedAt: previewSession.updatedAt,
      })
      .from(previewSession)
      .where(and(isActivePreviewSession, isNotNull(previewSession.sandboxId)))
      .orderBy(previewSession.updatedAt)
      .limit(limit);
    return rows.map((row) => ({
      ...row,
      sandboxId: row.sandboxId as string,
      status: row.status as ActivePreviewSessionStatus,
    }));
  }

  // ready → paused.
  async markPreviewSessionPaused(input: { sessionId: string; pausedAt: Date }): Promise<boolean> {
    const moved = await (
      await this.getDatabase()
    )
      .update(previewSession)
      .set({ status: 'paused', pausedAt: input.pausedAt, updatedAt: input.pausedAt })
      .where(and(eq(previewSession.id, input.sessionId), eq(previewSession.status, 'ready')))
      .returning({ id: previewSession.id });
    return moved.length > 0;
  }

  // creating | ready | paused → stopped.
  async markPreviewSessionStopped(input: { sessionId: string; endedAt: Date }): Promise<boolean> {
    const moved = await (
      await this.getDatabase()
    )
      .update(previewSession)
      .set({ status: 'stopped', endedAt: input.endedAt, updatedAt: input.endedAt })
      .where(and(eq(previewSession.id, input.sessionId), isActivePreviewSession))
      .returning({ id: previewSession.id });
    return moved.length > 0;
  }

  async touchActivePreviewSessionHeartbeat(input: {
    projectId: string;
    now: Date;
  }): Promise<TouchedPreviewSession | null> {
    const [touched] = await (
      await this.getDatabase()
    )
      .update(previewSession)
      .set({ lastHeartbeatAt: input.now, updatedAt: input.now })
      .where(and(eq(previewSession.projectId, input.projectId), isActivePreviewSession))
      .returning({
        id: previewSession.id,
        status: previewSession.status,
        sandboxId: previewSession.sandboxId,
        revisionId: previewSession.revisionId,
      });
    if (!touched) return null;
    return { ...touched, status: touched.status as ActivePreviewSessionStatus };
  }

  async findActivePreviewSessionForProject(
    projectId: string
  ): Promise<ActivePreviewSessionSummary | null> {
    const [row] = await (
      await this.getDatabase()
    )
      .select({
        id: previewSession.id,
        sandboxId: previewSession.sandboxId,
        revisionId: previewSession.revisionId,
      })
      .from(previewSession)
      .where(and(eq(previewSession.projectId, projectId), isActivePreviewSession))
      .limit(1);
    return row ?? null;
  }

  async findProjectHeadRevision(
    projectId: string
  ): Promise<{ userId: string; headRevisionId: string | null } | null> {
    const [row] = await (await this.getDatabase())
      .select({ userId: project.userId, headRevisionId: project.headRevisionId })
      .from(project)
      .where(eq(project.id, projectId))
      .limit(1);
    return row ?? null;
  }

  async findCodeGenerationForControlToken(
    codeGenerationId: string
  ): Promise<ControlledCodeGenerationRow | null> {
    const [row] = await (
      await this.getDatabase()
    )
      .select({
        id: codeGeneration.id,
        userId: codeGeneration.userId,
        planId: codeGeneration.planId,
        jobId: codeGeneration.jobId,
        projectId: codeGeneration.projectId,
        sandboxId: codeGeneration.sandboxId,
        sandboxStatus: codeGeneration.sandboxStatus,
      })
      .from(codeGeneration)
      .where(eq(codeGeneration.id, codeGenerationId))
      .limit(1);
    return row ?? null;
  }

  async findLatestCodeGenerationForProject(
    projectId: string
  ): Promise<{ id: string; jobId: string | null; planId: string } | null> {
    const [row] = await (await this.getDatabase())
      .select({ id: codeGeneration.id, jobId: codeGeneration.jobId, planId: codeGeneration.planId })
      .from(codeGeneration)
      .where(eq(codeGeneration.projectId, projectId))
      .orderBy(desc(codeGeneration.createdAt))
      .limit(1);
    return row ?? null;
  }

  async updateLegacyCodeGenerationSandboxState(input: {
    codeGenerationId: string;
    status?: CodeGenerationSandboxStatus;
    errorMessage?: string | null;
  }): Promise<void> {
    await (
      await this.getDatabase()
    )
      .update(codeGeneration)
      .set({
        ...(input.status ? { sandboxStatus: input.status } : {}),
        ...(input.errorMessage !== undefined ? { sandboxErrorMessage: input.errorMessage } : {}),
        updatedAt: new Date(),
      })
      .where(eq(codeGeneration.id, input.codeGenerationId));
  }
}

export const presenceSessionRepository = new PostgresPresenceSessionRepository();
