// Built by spec 11 of feature 001-architecture-revamp: the turn and revision rows the
// edit and revert flows read and write.
import { randomUUID } from 'node:crypto';

import type { db } from '@repo/db';
import { project, revision, thread, turn } from '@repo/db/schema';
import type {
  RevisionBuildStatus,
  RevisionSource,
  RevisionSummary,
  TurnFailureReason,
  TurnKind,
  TurnStatus,
  TurnSummary,
} from '@repo/types';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';

import { InternalServerError } from '../../../errors/api-error';

export type ProjectForTurnRow = {
  id: string;
  userId: string;
  techStack: string;
  headRevisionId: string | null;
  name: string;
};

export type ThreadRow = { id: string; projectId: string };

export type TurnRow = {
  id: string;
  projectId: string;
  threadId: string;
  kind: TurnKind;
  status: TurnStatus;
  jobId: string;
  userMessage: string;
  assistantSummary: string | null;
  baseRevisionId: string | null;
  resultRevisionId: string | null;
  parentTurnId: string | null;
  repairAttempt: number;
  failureReason: TurnFailureReason | null;
  errorMessage: string | null;
  createdAt: Date;
  startedAt: Date | null;
  completedAt: Date | null;
};

export type RevisionInProjectRow = {
  id: string;
  projectId: string;
  number: number;
  parentRevisionId: string | null;
  turnId: string | null;
  source: RevisionSource;
  fileCount: number;
  bytes: number;
  sha256: string;
  buildStatus: RevisionBuildStatus;
  createdAt: Date;
};

/** The project already has a queued or running turn (unique index turn_one_active_per_project_idx). */
export class ActiveTurnAlreadyExistsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ActiveTurnAlreadyExistsError';
  }
}

type InsertTurnInput = {
  projectId: string;
  threadId: string;
  userId: string;
  baseRevisionId: string;
  userMessage: string;
  jobId: string;
};

export interface ProjectTurnsRepository {
  findOwnedProjectForTurns(input: {
    userId: string;
    projectId: string;
  }): Promise<ProjectForTurnRow | null>;
  findThreadInProject(input: { projectId: string; threadId: string }): Promise<ThreadRow | null>;
  findDefaultThreadForProject(projectId: string): Promise<ThreadRow | null>;
  findRevisionInProject(input: {
    projectId: string;
    revisionId: string;
  }): Promise<RevisionInProjectRow | null>;
  insertQueuedEditTurn(input: InsertTurnInput): Promise<TurnRow>;
  insertRunningRevertTurn(input: InsertTurnInput): Promise<TurnRow>;
  markTurnAsCompleted(input: {
    turnId: string;
    resultRevisionId: string;
    assistantSummary: string;
  }): Promise<TurnRow | null>;
  markTurnAsFailed(input: {
    turnId: string;
    reason: TurnFailureReason;
    message: string;
  }): Promise<TurnRow | null>;
}

type Database = typeof db;

/** The shared client, loaded on first use so importing this module needs no DATABASE_URL. */
async function defaultDatabase(): Promise<Database> {
  return (await import('@repo/db')).db;
}

const POSTGRES_UNIQUE_VIOLATION = '23505';

/** True when Postgres refused a duplicate key; drizzle wraps the pg error in `cause`. */
function isUniqueViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  if ((error as { code?: unknown }).code === POSTGRES_UNIQUE_VIOLATION) return true;
  return isUniqueViolation((error as { cause?: unknown }).cause);
}

const turnColumns = {
  id: turn.id,
  projectId: turn.projectId,
  threadId: turn.threadId,
  kind: turn.kind,
  status: turn.status,
  jobId: turn.jobId,
  userMessage: turn.userMessage,
  assistantSummary: turn.assistantSummary,
  baseRevisionId: turn.baseRevisionId,
  resultRevisionId: turn.resultRevisionId,
  parentTurnId: turn.parentTurnId,
  repairAttempt: turn.repairAttempt,
  failureReason: turn.failureReason,
  errorMessage: turn.errorMessage,
  createdAt: turn.createdAt,
  startedAt: turn.startedAt,
  completedAt: turn.completedAt,
};

export class PostgresProjectTurnsRepository implements ProjectTurnsRepository {
  constructor(private readonly injectedDatabase?: Database) {}

  private async database(): Promise<Database> {
    return this.injectedDatabase ?? (await defaultDatabase());
  }

  async findOwnedProjectForTurns(input: {
    userId: string;
    projectId: string;
  }): Promise<ProjectForTurnRow | null> {
    const database = await this.database();
    const [row] = await database
      .select({
        id: project.id,
        userId: project.userId,
        techStack: project.techStack,
        headRevisionId: project.headRevisionId,
        name: project.name,
      })
      .from(project)
      .where(
        and(
          eq(project.id, input.projectId),
          eq(project.userId, input.userId),
          isNull(project.archivedAt)
        )
      )
      .limit(1);
    return row ?? null;
  }

  async findThreadInProject(input: {
    projectId: string;
    threadId: string;
  }): Promise<ThreadRow | null> {
    const database = await this.database();
    const [row] = await database
      .select({ id: thread.id, projectId: thread.projectId })
      .from(thread)
      .where(and(eq(thread.id, input.threadId), eq(thread.projectId, input.projectId)))
      .limit(1);
    return row ?? null;
  }

  async findDefaultThreadForProject(projectId: string): Promise<ThreadRow | null> {
    const database = await this.database();
    const [row] = await database
      .select({ id: thread.id, projectId: thread.projectId })
      .from(thread)
      .where(eq(thread.projectId, projectId))
      .orderBy(asc(thread.createdAt), asc(thread.id))
      .limit(1);
    return row ?? null;
  }

  async findRevisionInProject(input: {
    projectId: string;
    revisionId: string;
  }): Promise<RevisionInProjectRow | null> {
    const database = await this.database();
    const [row] = await database
      .select({
        id: revision.id,
        projectId: revision.projectId,
        number: revision.number,
        parentRevisionId: revision.parentRevisionId,
        turnId: revision.turnId,
        source: revision.source,
        fileCount: revision.fileCount,
        bytes: revision.bytes,
        sha256: revision.sha256,
        buildStatus: revision.buildStatus,
        createdAt: revision.createdAt,
      })
      .from(revision)
      .where(and(eq(revision.id, input.revisionId), eq(revision.projectId, input.projectId)))
      .limit(1);
    return row ?? null;
  }

  async insertQueuedEditTurn(input: InsertTurnInput): Promise<TurnRow> {
    return this.insertTurn(input, { kind: 'edit', status: 'queued', startedAt: null });
  }

  async insertRunningRevertTurn(input: InsertTurnInput): Promise<TurnRow> {
    return this.insertTurn(input, { kind: 'revert', status: 'running', startedAt: sql`now()` });
  }

  /** Only a running turn can complete; a late write never moves a finished turn. */
  async markTurnAsCompleted(input: {
    turnId: string;
    resultRevisionId: string;
    assistantSummary: string;
  }): Promise<TurnRow | null> {
    const database = await this.database();
    const [row] = await database
      .update(turn)
      .set({
        status: 'completed',
        resultRevisionId: input.resultRevisionId,
        assistantSummary: input.assistantSummary,
        completedAt: sql`now()`,
        updatedAt: sql`now()`,
      })
      .where(and(eq(turn.id, input.turnId), eq(turn.status, 'running')))
      .returning(turnColumns);
    return row ?? null;
  }

  /** Only a queued or running turn can fail; a late write never moves a finished turn. */
  async markTurnAsFailed(input: {
    turnId: string;
    reason: TurnFailureReason;
    message: string;
  }): Promise<TurnRow | null> {
    const database = await this.database();
    const [row] = await database
      .update(turn)
      .set({
        status: 'failed',
        failureReason: input.reason,
        errorMessage: input.message,
        completedAt: sql`now()`,
        updatedAt: sql`now()`,
      })
      .where(and(eq(turn.id, input.turnId), inArray(turn.status, ['queued', 'running'])))
      .returning(turnColumns);
    return row ?? null;
  }

  private async insertTurn(
    input: InsertTurnInput,
    shape: { kind: TurnKind; status: TurnStatus; startedAt: ReturnType<typeof sql> | null }
  ): Promise<TurnRow> {
    const database = await this.database();
    try {
      const [row] = await database
        .insert(turn)
        .values({
          id: randomUUID(),
          projectId: input.projectId,
          threadId: input.threadId,
          userId: input.userId,
          kind: shape.kind,
          status: shape.status,
          jobId: input.jobId,
          userMessage: input.userMessage,
          baseRevisionId: input.baseRevisionId,
          startedAt: shape.startedAt,
        })
        .returning(turnColumns);
      if (!row) {
        throw new InternalServerError('Inserting the turn returned no row.');
      }
      return row;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ActiveTurnAlreadyExistsError(
          `Project ${input.projectId} already has a queued or running turn.`
        );
      }
      throw error;
    }
  }
}

export function mapTurnRowToSummary(row: TurnRow): TurnSummary {
  return {
    id: row.id,
    projectId: row.projectId,
    threadId: row.threadId,
    kind: row.kind,
    status: row.status,
    userMessage: row.userMessage,
    assistantSummary: row.assistantSummary,
    baseRevisionId: row.baseRevisionId,
    resultRevisionId: row.resultRevisionId,
    parentTurnId: row.parentTurnId,
    repairAttempt: row.repairAttempt,
    failureReason: row.failureReason,
    errorMessage: row.errorMessage,
    createdAt: row.createdAt.toISOString(),
    startedAt: row.startedAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
  };
}

export function mapRevisionRowToSummary(row: RevisionInProjectRow): RevisionSummary {
  return {
    id: row.id,
    projectId: row.projectId,
    number: row.number,
    parentRevisionId: row.parentRevisionId,
    turnId: row.turnId,
    source: row.source,
    fileCount: row.fileCount,
    bytes: row.bytes,
    sha256: row.sha256,
    buildStatus: row.buildStatus,
    createdAt: row.createdAt.toISOString(),
  };
}

export const projectTurnsRepository: ProjectTurnsRepository = new PostgresProjectTurnsRepository();
