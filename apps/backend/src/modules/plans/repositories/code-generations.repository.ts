import type { db } from '@repo/db';
import { codeGeneration } from '@repo/db/schema';
import { and, desc, eq, sql } from 'drizzle-orm';

type Database = typeof db;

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

/** Single-row reads only: the legacy hydrate needs the XML and files. */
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

/** The shared client, loaded on first use so importing this module needs no DATABASE_URL. */
async function defaultDatabase(): Promise<Database> {
  return (await import('@repo/db')).db;
}

export class PostgresCodeGenerationsRepository implements CodeGenerationsRepository {
  constructor(private readonly injectedDatabase?: Database) {}

  private async database(): Promise<Database> {
    return this.injectedDatabase ?? (await defaultDatabase());
  }

  async listCodeGenerationHistoryForUser(userId: string): Promise<CodeGenerationHistoryRow[]> {
    const database = await this.database();
    // CASE guards jsonb_array_length, which fails on objects and scalars (AND does not short-circuit
    // in SQL); a null column gives a null jsonb_typeof and so false.
    return database
      .select({
        id: codeGeneration.id,
        planId: codeGeneration.planId,
        status: codeGeneration.status,
        artifactS3Key: codeGeneration.artifactS3Key,
        projectId: codeGeneration.projectId,
        hasArtifactXml: sql<boolean>`${codeGeneration.artifactXml} IS NOT NULL`,
        hasFiles: sql<boolean>`CASE WHEN jsonb_typeof(${codeGeneration.files}) = 'array' THEN jsonb_array_length(${codeGeneration.files}) > 0 ELSE false END`,
      })
      .from(codeGeneration)
      .where(eq(codeGeneration.userId, userId))
      .orderBy(desc(codeGeneration.createdAt));
  }

  async findCodeGenerationForUser(input: {
    userId: string;
    codeGenerationId: string;
  }): Promise<CodeGenerationDetailRow | null> {
    const database = await this.database();
    const [row] = await database
      .select()
      .from(codeGeneration)
      .where(
        and(eq(codeGeneration.userId, input.userId), eq(codeGeneration.id, input.codeGenerationId))
      )
      .limit(1);
    return row ?? null;
  }

  async findLatestCodeGenerationForPlan(input: {
    userId: string;
    planId: string;
  }): Promise<CodeGenerationDetailRow | null> {
    const database = await this.database();
    const [row] = await database
      .select()
      .from(codeGeneration)
      .where(and(eq(codeGeneration.userId, input.userId), eq(codeGeneration.planId, input.planId)))
      .orderBy(desc(codeGeneration.createdAt))
      .limit(1);
    return row ?? null;
  }

  async markCodeGenerationAsQueueFailed(input: {
    codeGenerationId: string;
    message: string;
  }): Promise<void> {
    const database = await this.database();
    await database
      .update(codeGeneration)
      .set({
        status: 'failed',
        errorMessage: input.message,
        completedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(codeGeneration.id, input.codeGenerationId));
  }
}

export const codeGenerationsRepository: CodeGenerationsRepository =
  new PostgresCodeGenerationsRepository();
