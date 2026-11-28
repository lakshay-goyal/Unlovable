/**
 * Status writes on the legacy `code_generation` row for create jobs (spec 06 of feature
 * 001-architecture-revamp). The web playground still reads this row, so the create worker keeps it
 * in step with the turn. Every status change is one conditional UPDATE: a finished row
 * (`completed`, `failed`) never moves again, so a late write cannot undo a final status.
 * Code is never written here: `artifact_xml`, `files` and `actions` stay NULL (the revision holds it).
 */
import type { db as defaultDatabase } from '@repo/db';
import { codeGeneration } from '@repo/db/schema';
import { and, eq, inArray } from 'drizzle-orm';

type Database = typeof defaultDatabase;

const STATUSES_THAT_CAN_START_OR_FINISH = ['queued', 'assigned', 'running'] as const;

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

export class PostgresCreateJobRepository implements CreateJobRepository {
  /** Without an argument the shared `@repo/db` client is loaded on first use, so importing this module needs no DATABASE_URL. */
  constructor(private readonly injectedDatabase?: Database) {}

  private async getDatabase(): Promise<Database> {
    return this.injectedDatabase ?? (await import('@repo/db')).db;
  }

  private rowCanStillMove(codeGenerationId: string) {
    return and(
      eq(codeGeneration.id, codeGenerationId),
      inArray(codeGeneration.status, [...STATUSES_THAT_CAN_START_OR_FINISH])
    );
  }

  // queued | assigned | running → running.
  async markCodeGenerationAsRunning(input: {
    codeGenerationId: string;
    workerName: string;
  }): Promise<boolean> {
    const now = new Date();
    const moved = await (await this.getDatabase())
      .update(codeGeneration)
      .set({ status: 'running', workerId: input.workerName, startedAt: now, updatedAt: now })
      .where(this.rowCanStillMove(input.codeGenerationId))
      .returning({ id: codeGeneration.id });
    return moved.length > 0;
  }

  // queued | assigned | running → completed.
  async markCodeGenerationAsCompleted(codeGenerationId: string): Promise<boolean> {
    const now = new Date();
    const moved = await (await this.getDatabase())
      .update(codeGeneration)
      .set({ status: 'completed', errorMessage: null, completedAt: now, updatedAt: now })
      .where(this.rowCanStillMove(codeGenerationId))
      .returning({ id: codeGeneration.id });
    return moved.length > 0;
  }

  // queued | assigned | running → failed.
  async markCodeGenerationAsFailed(input: {
    codeGenerationId: string;
    message: string;
  }): Promise<boolean> {
    const now = new Date();
    const moved = await (await this.getDatabase())
      .update(codeGeneration)
      .set({ status: 'failed', errorMessage: input.message, completedAt: now, updatedAt: now })
      .where(this.rowCanStillMove(input.codeGenerationId))
      .returning({ id: codeGeneration.id });
    return moved.length > 0;
  }

  // Any status: only the sandbox columns change.
  async markCodeGenerationSandboxAsUnsupported(input: {
    codeGenerationId: string;
    message: string;
  }): Promise<void> {
    await (
      await this.getDatabase()
    )
      .update(codeGeneration)
      .set({
        sandboxStatus: 'unsupported',
        sandboxErrorMessage: input.message,
        updatedAt: new Date(),
      })
      .where(eq(codeGeneration.id, input.codeGenerationId));
  }
}

export const createJobRepository: CreateJobRepository = new PostgresCreateJobRepository();
