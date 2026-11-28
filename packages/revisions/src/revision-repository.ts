/**
 * The database half of a commit. One transaction locks the project row, returns
 * the revision already made for the turn if there is one, checks HEAD, inserts
 * the revision with the next number and moves HEAD, so two commits for one
 * project can never both win. Used by StorageBackedRevisionStore.
 */
import type { db as defaultDatabase } from '@repo/db';
import { project, revision } from '@repo/db/schema';
import type { RevisionSource } from '@repo/types';
import { and, eq, sql } from 'drizzle-orm';

import { RevisionConflictError } from './revision-types';

export type RevisionRecord = typeof revision.$inferSelect;

export type NewRevisionValues = {
  id: string;
  projectId: string;
  parentRevisionId: string | null;
  turnId: string;
  source: RevisionSource;
  snapshotKey: string;
  manifestKey: string;
  patchKey: string | null;
  sha256: string;
  bytes: number;
  fileCount: number;
};

export type InsertRevisionResult =
  | { status: 'inserted'; revision: RevisionRecord }
  | { status: 'turn_already_committed'; revision: RevisionRecord };

export interface RevisionRepository {
  findRevisionByTurnId(turnId: string): Promise<RevisionRecord | null>;
  findRevisionInProject(input: {
    projectId: string;
    revisionId: string;
  }): Promise<RevisionRecord | null>;
  /** Throws RevisionConflictError when HEAD moved or the project row is missing. */
  insertRevisionAndMoveProjectHead(values: NewRevisionValues): Promise<InsertRevisionResult>;
}

export const PROJECT_CHANGED_DURING_SAVE_MESSAGE =
  'The project changed while this revision was being saved. Please try again.';

type Database = typeof defaultDatabase;

/** Postgres reports a unique violation as 23505; drizzle may wrap the driver error in `cause`. */
function isUniqueViolation(error: unknown): boolean {
  const candidate = error as { code?: string; cause?: { code?: string } } | null;
  return candidate?.code === '23505' || candidate?.cause?.code === '23505';
}

export class PostgresRevisionRepository implements RevisionRepository {
  /** Without an argument the shared `@repo/db` client is loaded on first use, so importing this module needs no DATABASE_URL. */
  constructor(private readonly injectedDatabase?: Database) {}

  private async getDatabase(): Promise<Database> {
    return this.injectedDatabase ?? (await import('@repo/db')).db;
  }

  async findRevisionByTurnId(turnId: string): Promise<RevisionRecord | null> {
    const database = await this.getDatabase();
    const rows = await database.select().from(revision).where(eq(revision.turnId, turnId)).limit(1);
    return rows[0] ?? null;
  }

  async findRevisionInProject(input: {
    projectId: string;
    revisionId: string;
  }): Promise<RevisionRecord | null> {
    const database = await this.getDatabase();
    const rows = await database
      .select()
      .from(revision)
      .where(and(eq(revision.id, input.revisionId), eq(revision.projectId, input.projectId)))
      .limit(1);
    return rows[0] ?? null;
  }

  async insertRevisionAndMoveProjectHead(values: NewRevisionValues): Promise<InsertRevisionResult> {
    try {
      return await this.runCommitTransaction(values);
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      // Safety net: another worker committed this turn first; the transaction is already rolled back.
      const existing = await this.findRevisionByTurnId(values.turnId);
      if (!existing) throw error;
      return { status: 'turn_already_committed', revision: existing };
    }
  }

  private async runCommitTransaction(values: NewRevisionValues): Promise<InsertRevisionResult> {
    const database = await this.getDatabase();
    return database.transaction(async (transaction): Promise<InsertRevisionResult> => {
      // Statement 1: lock the project row so no other commit for this project runs until we finish.
      const projectRows = await transaction
        .select({ headRevisionId: project.headRevisionId })
        .from(project)
        .where(eq(project.id, values.projectId))
        .for('update');
      const lockedProject = projectRows[0];

      // Statement 2: a worker that held the lock before us may have committed this turn and moved
      // HEAD. Check the turn before HEAD, or the loser of a same-turn race would see a conflict.
      const sameTurnRows = await transaction
        .select()
        .from(revision)
        .where(eq(revision.turnId, values.turnId))
        .limit(1);
      const alreadyCommitted = sameTurnRows[0];
      if (alreadyCommitted) return { status: 'turn_already_committed', revision: alreadyCommitted };

      if (!lockedProject || lockedProject.headRevisionId !== values.parentRevisionId) {
        throw new RevisionConflictError(PROJECT_CHANGED_DURING_SAVE_MESSAGE);
      }

      // Statement 3: the next revision number; safe because the project row is locked.
      const numberRows = await transaction
        .select({ nextNumber: sql<number>`coalesce(max(${revision.number}), 0) + 1` })
        .from(revision)
        .where(eq(revision.projectId, values.projectId));
      const nextNumber = Number(numberRows[0]?.nextNumber ?? 1);

      // Statement 4: insert the revision row.
      const insertedRows = await transaction
        .insert(revision)
        .values({ ...values, number: nextNumber })
        .returning();
      const inserted = insertedRows[0];
      if (!inserted) throw new Error('The revision insert returned no row.');

      // Statement 5: point HEAD at the new revision.
      await transaction
        .update(project)
        .set({ headRevisionId: inserted.id, updatedAt: new Date() })
        .where(eq(project.id, values.projectId));

      // Statement 6: returning commits the transaction.
      return { status: 'inserted', revision: inserted };
    });
  }
}
