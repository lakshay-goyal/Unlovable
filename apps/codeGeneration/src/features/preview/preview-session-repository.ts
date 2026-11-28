/**
 * Preview session and legacy sandbox-column writes for the Preview Manager (spec 08). Every
 * status write is one conditional UPDATE that only moves active rows (creating, ready, paused),
 * and the partial unique index keeps at most one active session per project.
 */
import { randomUUID } from 'node:crypto';

import type { db as defaultDatabase } from '@repo/db';
import { codeGeneration, previewSession, revision } from '@repo/db/schema';
import type { CodeGenerationSandboxStatus } from '@repo/types';
import { and, desc, eq, inArray } from 'drizzle-orm';

export type PreviewSessionRecord = typeof previewSession.$inferSelect;

type Database = typeof defaultDatabase;

export const ACTIVE_PREVIEW_SESSION_STATUSES = ['creating', 'ready', 'paused'] as const;

export interface PreviewSessionRepository {
  findActivePreviewSessionForProject(projectId: string): Promise<PreviewSessionRecord | null>;
  insertCreatingPreviewSession(input: {
    projectId: string;
    userId: string;
    templateAlias: string;
    now: Date;
  }): Promise<PreviewSessionRecord>;
  setPreviewSessionSandboxId(input: {
    sessionId: string;
    sandboxId: string;
    now: Date;
  }): Promise<void>;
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

/** Postgres reports a unique violation as 23505; drizzle may wrap the driver error in `cause`. */
function isUniqueViolation(error: unknown): boolean {
  const candidate = error as { code?: string; cause?: { code?: string } } | null;
  return candidate?.code === '23505' || candidate?.cause?.code === '23505';
}

export class PostgresPreviewSessionRepository implements PreviewSessionRepository {
  /** Without an argument the shared `@repo/db` client is loaded on first use, so importing this module needs no DATABASE_URL. */
  constructor(private readonly injectedDatabase?: Database) {}

  private async getDatabase(): Promise<Database> {
    return this.injectedDatabase ?? (await import('@repo/db')).db;
  }

  private isActiveSession(sessionId: string) {
    return and(
      eq(previewSession.id, sessionId),
      inArray(previewSession.status, [...ACTIVE_PREVIEW_SESSION_STATUSES])
    );
  }

  async findActivePreviewSessionForProject(
    projectId: string
  ): Promise<PreviewSessionRecord | null> {
    const [row] = await (
      await this.getDatabase()
    )
      .select()
      .from(previewSession)
      .where(
        and(
          eq(previewSession.projectId, projectId),
          inArray(previewSession.status, [...ACTIVE_PREVIEW_SESSION_STATUSES])
        )
      )
      .limit(1);
    return row ?? null;
  }

  // Insert a creating row; when another active row exists (unique index), return that row instead.
  async insertCreatingPreviewSession(input: {
    projectId: string;
    userId: string;
    templateAlias: string;
    now: Date;
  }): Promise<PreviewSessionRecord> {
    try {
      const [row] = await (
        await this.getDatabase()
      )
        .insert(previewSession)
        .values({
          id: randomUUID(),
          projectId: input.projectId,
          userId: input.userId,
          templateAlias: input.templateAlias,
          status: 'creating',
          startedAt: input.now,
          createdAt: input.now,
          updatedAt: input.now,
        })
        .returning();
      if (!row)
        throw new Error(
          `Inserting a preview session for project ${input.projectId} returned no row.`
        );
      return row;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const existing = await this.findActivePreviewSessionForProject(input.projectId);
      if (!existing) throw error;
      return existing;
    }
  }

  async setPreviewSessionSandboxId(input: {
    sessionId: string;
    sandboxId: string;
    now: Date;
  }): Promise<void> {
    await (await this.getDatabase())
      .update(previewSession)
      .set({ sandboxId: input.sandboxId, updatedAt: input.now })
      .where(eq(previewSession.id, input.sessionId));
  }

  async markPreviewSessionReady(input: {
    sessionId: string;
    revisionId: string;
    previewUrl: string;
    port: number;
    packageJsonSha256: string | null;
    readyAt: Date;
    /** Set when the server answered with errors (verdict `up`), so the next ensure restarts it. */
    errorMessage?: string | null;
  }): Promise<void> {
    await (
      await this.getDatabase()
    )
      .update(previewSession)
      .set({
        status: 'ready',
        revisionId: input.revisionId,
        previewUrl: input.previewUrl,
        port: input.port,
        packageJsonSha256: input.packageJsonSha256,
        readyAt: input.readyAt,
        pausedAt: null,
        errorMessage: input.errorMessage ?? null,
        updatedAt: input.readyAt,
      })
      .where(this.isActiveSession(input.sessionId));
  }

  async markPreviewSessionStopped(input: { sessionId: string; endedAt: Date }): Promise<void> {
    await (await this.getDatabase())
      .update(previewSession)
      .set({ status: 'stopped', endedAt: input.endedAt, updatedAt: input.endedAt })
      .where(this.isActiveSession(input.sessionId));
  }

  async markPreviewSessionFailed(input: {
    sessionId: string;
    errorMessage: string;
    endedAt: Date;
  }): Promise<void> {
    await (
      await this.getDatabase()
    )
      .update(previewSession)
      .set({
        status: 'failed',
        errorMessage: input.errorMessage,
        endedAt: input.endedAt,
        updatedAt: input.endedAt,
      })
      .where(this.isActiveSession(input.sessionId));
  }

  async updateRevisionBuildStatus(input: {
    revisionId: string;
    buildStatus: 'passing' | 'failing';
  }): Promise<void> {
    await (await this.getDatabase())
      .update(revision)
      .set({ buildStatus: input.buildStatus })
      .where(eq(revision.id, input.revisionId));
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

  // Same column mapping as `features/codegen/repository.ts` `updateSandboxState`; undefined keys are left alone.
  async updateLegacyCodeGenerationSandboxColumns(input: {
    codeGenerationId: string;
    status: CodeGenerationSandboxStatus;
    sandboxId: string | null;
    templateAlias: string | null;
    previewUrl?: string | null;
    port?: number | null;
    errorMessage?: string | null;
    readyAt?: Date | null;
    now: Date;
  }): Promise<void> {
    await (
      await this.getDatabase()
    )
      .update(codeGeneration)
      .set({
        sandboxStatus: input.status,
        sandboxId: input.sandboxId,
        sandboxTemplate: input.templateAlias,
        ...(input.previewUrl !== undefined ? { sandboxPreviewUrl: input.previewUrl } : {}),
        ...(input.port !== undefined ? { sandboxPort: input.port } : {}),
        ...(input.errorMessage !== undefined ? { sandboxErrorMessage: input.errorMessage } : {}),
        ...(input.readyAt !== undefined ? { sandboxReadyAt: input.readyAt } : {}),
        updatedAt: input.now,
      })
      .where(eq(codeGeneration.id, input.codeGenerationId));
  }
}

export const previewSessionRepository: PreviewSessionRepository =
  new PostgresPreviewSessionRepository();
