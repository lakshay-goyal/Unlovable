/**
 * Database writes for the codegen reaper and the legacy list drain.
 *
 * Every method is one conditional `UPDATE … WHERE status … RETURNING`, so a row
 * moves only if it is still active (and old enough) at the moment of the update.
 * That makes the reaper safe to run on two orchestrator replicas at once, and a
 * row a worker finished a moment earlier is never touched: `RETURNING` is empty,
 * so no event is published for it. Used by `stale-codegen-reaper.ts` and
 * `legacy-list-drain.ts`.
 */

import type { db } from '@repo/db';
import { codeGeneration, previewSession, turn } from '@repo/db/schema';
import { and, eq, inArray, isNull, lt, or } from 'drizzle-orm';

export type StaleTurnRow = {
  turnId: string;
  projectId: string;
  codeGenerationId: string | null;
};

export type FailedCodeGenerationRow = {
  codeGenerationId: string;
  jobId: string | null;
  planId: string;
};

export type FailedPreviewSessionRow = {
  sessionId: string;
  projectId: string;
  revisionId: string | null;
};

export interface StaleCodegenRowsRepository {
  failStaleTurns(input: {
    startedBefore: Date;
    queuedBefore: Date;
    message: string;
  }): Promise<StaleTurnRow[]>;
  failCodeGenerationIfActive(input: {
    codeGenerationId: string;
    message: string;
  }): Promise<FailedCodeGenerationRow | null>;
  failStaleLegacyCodeGenerations(input: {
    updatedBefore: Date;
    message: string;
  }): Promise<FailedCodeGenerationRow[]>;
  failStalePreviewCreations(input: {
    updatedBefore: Date;
    message: string;
  }): Promise<FailedPreviewSessionRow[]>;
}

/** A legacy code_generation row is still in progress while it is in one of these statuses. */
const ACTIVE_CODE_GENERATION_STATUSES = ['queued', 'assigned', 'running'];

const failedCodeGenerationColumns = {
  codeGenerationId: codeGeneration.id,
  jobId: codeGeneration.jobId,
  planId: codeGeneration.planId,
};

type Database = Pick<typeof db, 'update'>;

/** The shared client, loaded on first use so importing this module needs no DATABASE_URL. */
async function loadSharedDatabase(): Promise<Database> {
  return (await import('@repo/db')).db;
}

export class PostgresStaleCodegenRowsRepository implements StaleCodegenRowsRepository {
  /** Production leaves `database` out (the shared `@repo/db` client); tests pass their own. */
  constructor(private readonly database?: Database) {}

  private async getDatabase(): Promise<Database> {
    return this.database ?? (await loadSharedDatabase());
  }

  /**
   * Fails turns that are `running` and started before `startedBefore`, or still
   * `queued` and created before `queuedBefore`. The status check in the WHERE
   * means a turn a worker completed in the meantime is left alone.
   */
  async failStaleTurns(input: {
    startedBefore: Date;
    queuedBefore: Date;
    message: string;
  }): Promise<StaleTurnRow[]> {
    const now = new Date();
    const database = await this.getDatabase();
    return database
      .update(turn)
      .set({
        status: 'failed',
        failureReason: 'stale_job',
        errorMessage: input.message,
        completedAt: now,
        updatedAt: now,
      })
      .where(
        or(
          and(eq(turn.status, 'running'), lt(turn.startedAt, input.startedBefore)),
          and(eq(turn.status, 'queued'), lt(turn.createdAt, input.queuedBefore))
        )
      )
      .returning({
        turnId: turn.id,
        projectId: turn.projectId,
        codeGenerationId: turn.codeGenerationId,
      });
  }

  /**
   * Fails one code_generation row, but only while it is still queued/assigned/running.
   * Returns null when the row is missing or already finished.
   */
  async failCodeGenerationIfActive(input: {
    codeGenerationId: string;
    message: string;
  }): Promise<FailedCodeGenerationRow | null> {
    const now = new Date();
    const database = await this.getDatabase();
    const rows = await database
      .update(codeGeneration)
      .set({ status: 'failed', errorMessage: input.message, completedAt: now, updatedAt: now })
      .where(
        and(
          eq(codeGeneration.id, input.codeGenerationId),
          inArray(codeGeneration.status, ACTIVE_CODE_GENERATION_STATUSES)
        )
      )
      .returning(failedCodeGenerationColumns);
    return rows[0] ?? null;
  }

  /**
   * Fails legacy code_generation rows (no turn) that are still active and were last
   * written before `updatedBefore`. Rows with a turn are left to `failStaleTurns`.
   */
  async failStaleLegacyCodeGenerations(input: {
    updatedBefore: Date;
    message: string;
  }): Promise<FailedCodeGenerationRow[]> {
    const now = new Date();
    const database = await this.getDatabase();
    return database
      .update(codeGeneration)
      .set({ status: 'failed', errorMessage: input.message, completedAt: now, updatedAt: now })
      .where(
        and(
          isNull(codeGeneration.turnId),
          inArray(codeGeneration.status, ACTIVE_CODE_GENERATION_STATUSES),
          lt(codeGeneration.updatedAt, input.updatedBefore)
        )
      )
      .returning(failedCodeGenerationColumns);
  }

  /** Fails preview sessions stuck in `creating` since before `updatedBefore`. */
  async failStalePreviewCreations(input: {
    updatedBefore: Date;
    message: string;
  }): Promise<FailedPreviewSessionRow[]> {
    const now = new Date();
    const database = await this.getDatabase();
    return database
      .update(previewSession)
      .set({ status: 'failed', errorMessage: input.message, endedAt: now, updatedAt: now })
      .where(
        and(
          eq(previewSession.status, 'creating'),
          lt(previewSession.updatedAt, input.updatedBefore)
        )
      )
      .returning({
        sessionId: previewSession.id,
        projectId: previewSession.projectId,
        revisionId: previewSession.revisionId,
      });
  }
}
