/**
 * Turn status writes shared by the create, edit and preview workers (specs 06, 07, 08).
 * Every status change is one conditional UPDATE, so two workers can never both move a turn.
 */
import { randomUUID } from 'node:crypto';

import type { db as defaultDatabase } from '@repo/db';
import { project, turn } from '@repo/db/schema';
import type { TurnFailureReason } from '@repo/types';
import { and, desc, eq, inArray } from 'drizzle-orm';

import { AUTOMATIC_REPAIR_USER_MESSAGE } from './repair-turn-message';
import type { TurnStartResult } from '@repo/types/codeGeneration/features/turns/turn-repository';

export type TurnRecord = typeof turn.$inferSelect;
export type ProjectRecord = typeof project.$inferSelect;

type Database = typeof defaultDatabase;

export interface TurnRepository {
  findTurnById(turnId: string): Promise<TurnRecord | null>;
  findProjectById(projectId: string): Promise<ProjectRecord | null>;
  markTurnAsRunningIfStillQueued(turnId: string): Promise<TurnStartResult>;
  markTurnAsCompleted(input: {
    turnId: string;
    resultRevisionId: string | null;
    assistantSummary: string | null;
    turnXmlKey: string | null;
  }): Promise<boolean>;
  markTurnAsFailed(input: {
    turnId: string;
    reason: TurnFailureReason;
    message: string;
  }): Promise<boolean>;
  listRecentTurnsForThread(input: { threadId: string; limit: number }): Promise<TurnRecord[]>;
  createRepairTurn(input: {
    projectId: string;
    threadId: string;
    userId: string;
    parentTurnId: string;
    baseRevisionId: string;
    repairAttempt: number;
    errorText: string;
  }): Promise<TurnRecord | null>;
}

/** Postgres reports a unique violation as 23505; drizzle may wrap the driver error in `cause`. */
function isUniqueViolation(error: unknown): boolean {
  const candidate = error as { code?: string; cause?: { code?: string } } | null;
  return candidate?.code === '23505' || candidate?.cause?.code === '23505';
}

export class PostgresTurnRepository implements TurnRepository {
  /** Without an argument the shared `@repo/db` client is loaded on first use, so importing this module needs no DATABASE_URL. */
  constructor(private readonly injectedDatabase?: Database) {}

  private async getDatabase(): Promise<Database> {
    return this.injectedDatabase ?? (await import('@repo/db')).db;
  }

  async findTurnById(turnId: string): Promise<TurnRecord | null> {
    const [row] = await (await this.getDatabase())
      .select()
      .from(turn)
      .where(eq(turn.id, turnId))
      .limit(1);
    return row ?? null;
  }

  async findProjectById(projectId: string): Promise<ProjectRecord | null> {
    const [row] = await (await this.getDatabase())
      .select()
      .from(project)
      .where(eq(project.id, projectId))
      .limit(1);
    return row ?? null;
  }

  // queued → running.
  async markTurnAsRunningIfStillQueued(turnId: string): Promise<TurnStartResult> {
    const now = new Date();
    const moved = await (
      await this.getDatabase()
    )
      .update(turn)
      .set({ status: 'running', startedAt: now, updatedAt: now })
      .where(and(eq(turn.id, turnId), eq(turn.status, 'queued')))
      .returning({ id: turn.id });
    if (moved.length > 0) return 'started';

    const current = await this.findTurnById(turnId);
    if (!current) return 'missing';
    return current.status === 'running' ? 'already_running' : 'already_finished';
  }

  // running → completed.
  async markTurnAsCompleted(input: {
    turnId: string;
    resultRevisionId: string | null;
    assistantSummary: string | null;
    turnXmlKey: string | null;
  }): Promise<boolean> {
    const now = new Date();
    const moved = await (
      await this.getDatabase()
    )
      .update(turn)
      .set({
        status: 'completed',
        resultRevisionId: input.resultRevisionId,
        assistantSummary: input.assistantSummary,
        turnXmlKey: input.turnXmlKey,
        completedAt: now,
        updatedAt: now,
      })
      .where(and(eq(turn.id, input.turnId), eq(turn.status, 'running')))
      .returning({ id: turn.id });
    return moved.length > 0;
  }

  // queued | running → failed.
  async markTurnAsFailed(input: {
    turnId: string;
    reason: TurnFailureReason;
    message: string;
  }): Promise<boolean> {
    const now = new Date();
    const moved = await (
      await this.getDatabase()
    )
      .update(turn)
      .set({
        status: 'failed',
        failureReason: input.reason,
        errorMessage: input.message,
        completedAt: now,
        updatedAt: now,
      })
      .where(and(eq(turn.id, input.turnId), inArray(turn.status, ['queued', 'running'])))
      .returning({ id: turn.id });
    return moved.length > 0;
  }

  // Read only: newest first; `id` breaks ties on equal `created_at` so the order is stable.
  async listRecentTurnsForThread(input: {
    threadId: string;
    limit: number;
  }): Promise<TurnRecord[]> {
    return (await this.getDatabase())
      .select()
      .from(turn)
      .where(eq(turn.threadId, input.threadId))
      .orderBy(desc(turn.createdAt), desc(turn.id))
      .limit(input.limit);
  }

  // Insert a queued repair turn; null when the project already has an active turn.
  // `errorText` is not persisted: it travels in the `codegen.repair` job payload, not on the turn row.
  async createRepairTurn(input: {
    projectId: string;
    threadId: string;
    userId: string;
    parentTurnId: string;
    baseRevisionId: string;
    repairAttempt: number;
    errorText: string;
  }): Promise<TurnRecord | null> {
    try {
      const [row] = await (
        await this.getDatabase()
      )
        .insert(turn)
        .values({
          id: randomUUID(),
          projectId: input.projectId,
          threadId: input.threadId,
          userId: input.userId,
          kind: 'repair',
          status: 'queued',
          jobId: randomUUID(),
          userMessage: AUTOMATIC_REPAIR_USER_MESSAGE,
          parentTurnId: input.parentTurnId,
          baseRevisionId: input.baseRevisionId,
          repairAttempt: input.repairAttempt,
        })
        .returning();
      return row ?? null;
    } catch (error) {
      if (isUniqueViolation(error)) return null;
      throw error;
    }
  }
}

export const turnRepository: TurnRepository = new PostgresTurnRepository();
