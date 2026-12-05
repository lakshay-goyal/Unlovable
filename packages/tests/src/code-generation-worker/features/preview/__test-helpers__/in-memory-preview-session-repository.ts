/**
 * Test-only preview session repository with the same rules as Postgres: one active session per
 * project (a second insert returns the existing row) and status writes that only move active rows.
 * `sessions` and `revisionBuildStatuses` are public so tests can seed and inspect them.
 */
/**
 * Test-only preview session repository with the same rules as Postgres: one active session per
 * project (a second insert returns the existing row) and status writes that only move active rows.
 * `sessions` and `revisionBuildStatuses` are public so tests can seed and inspect them.
 */
import { randomUUID } from 'node:crypto';

import {
  ACTIVE_PREVIEW_SESSION_STATUSES,
  type PreviewSessionRecord,
  type PreviewSessionRepository,
} from 'code-generation-worker/src/features/preview/sessions/preview-session-repository.ts';

import type { CodeGenerationSandboxStatus } from '@repo/shared-types';

function isActive(session: PreviewSessionRecord): boolean {
  return (ACTIVE_PREVIEW_SESSION_STATUSES as readonly string[]).includes(session.status);
}

export class InMemoryPreviewSessionRepository implements PreviewSessionRepository {
  sessions: PreviewSessionRecord[] = [];
  readonly revisionBuildStatuses = new Map<string, 'passing' | 'failing'>();

  async findActivePreviewSessionForProject(
    projectId: string
  ): Promise<PreviewSessionRecord | null> {
    return this.sessions.find((row) => row.projectId === projectId && isActive(row)) ?? null;
  }

  async insertCreatingPreviewSession(input: {
    projectId: string;
    userId: string;
    templateAlias: string;
    now: Date;
  }): Promise<PreviewSessionRecord> {
    const existing = await this.findActivePreviewSessionForProject(input.projectId);
    if (existing) return existing;
    const record: PreviewSessionRecord = {
      id: randomUUID(),
      projectId: input.projectId,
      userId: input.userId,
      revisionId: null,
      sandboxId: null,
      templateAlias: input.templateAlias,
      status: 'creating',
      previewUrl: null,
      port: null,
      packageJsonSha256: null,
      lastHeartbeatAt: null,
      errorMessage: null,
      startedAt: input.now,
      readyAt: null,
      pausedAt: null,
      endedAt: null,
      createdAt: input.now,
      updatedAt: input.now,
    };
    this.sessions.push(record);
    return { ...record };
  }

  async setPreviewSessionSandboxId(input: {
    sessionId: string;
    sandboxId: string;
    now: Date;
  }): Promise<boolean> {
    return this.updateSession(input.sessionId, true, {
      sandboxId: input.sandboxId,
      updatedAt: input.now,
    });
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
    this.updateSession(input.sessionId, true, {
      status: 'ready',
      revisionId: input.revisionId,
      previewUrl: input.previewUrl,
      port: input.port,
      packageJsonSha256: input.packageJsonSha256,
      readyAt: input.readyAt,
      pausedAt: null,
      errorMessage: input.errorMessage ?? null,
      updatedAt: input.readyAt,
    });
  }

  async markPreviewSessionStopped(input: { sessionId: string; endedAt: Date }): Promise<void> {
    this.updateSession(input.sessionId, true, {
      status: 'stopped',
      endedAt: input.endedAt,
      updatedAt: input.endedAt,
    });
  }

  async markPreviewSessionFailed(input: {
    sessionId: string;
    errorMessage: string;
    endedAt: Date;
  }): Promise<void> {
    this.updateSession(input.sessionId, true, {
      status: 'failed',
      errorMessage: input.errorMessage,
      endedAt: input.endedAt,
      updatedAt: input.endedAt,
    });
  }

  async updateRevisionBuildStatus(input: {
    revisionId: string;
    buildStatus: 'passing' | 'failing';
  }): Promise<void> {
    this.revisionBuildStatuses.set(input.revisionId, input.buildStatus);
  }

  /** No legacy rows by default; a test subclass seeds them. */
  async findLatestCodeGenerationForProject(
    _projectId: string
  ): Promise<{ id: string; jobId: string | null; planId: string } | null> {
    return null;
  }

  async updateLegacyCodeGenerationSandboxColumns(_input: {
    codeGenerationId: string;
    status: CodeGenerationSandboxStatus;
    sandboxId: string | null;
    templateAlias: string | null;
    now: Date;
  }): Promise<void> {}

  private updateSession(
    sessionId: string,
    onlyWhenActive: boolean,
    changes: Partial<PreviewSessionRecord>
  ): boolean {
    const index = this.sessions.findIndex((row) => row.id === sessionId);
    const current = this.sessions[index];
    if (!current) return false;
    if (onlyWhenActive && !isActive(current)) return false;
    this.sessions[index] = { ...current, ...changes };
    return true;
  }
}
