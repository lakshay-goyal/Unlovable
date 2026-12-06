import { and, asc, desc, eq, inArray, isNull, lt, sql, type SQL } from 'drizzle-orm';

import { previewSession, project, revision, thread, turn } from '@repo/database/schema';

import type { PreviewSessionStatus } from '@repo/shared-types';
import type {
  Database,
  PreviewSessionRow,
  ProjectListRow,
  ProjectReadRepository,
  RevisionRow,
  TurnRow,
} from '@repo/shared-types/backend/modules/projects/repositories/project-read.repository';

export type {
  ProjectReadRepository,
  TurnRow,
} from '@repo/shared-types/backend/modules/projects/repositories/project-read.repository';

/** A preview in one of these states is the project's active preview. */
const ACTIVE_PREVIEW_STATUSES: PreviewSessionStatus[] = ['creating', 'ready', 'paused'];

const projectListColumns = {
  id: project.id,
  name: project.name,
  techStack: project.techStack,
  headRevisionId: project.headRevisionId,
  headRevisionNumber: revision.number,
  activePreviewStatus: previewSession.status,
  originPlanId: project.originPlanId,
  createdAt: project.createdAt,
  updatedAt: project.updatedAt,
};

const turnColumns = {
  id: turn.id,
  projectId: turn.projectId,
  threadId: turn.threadId,
  userId: turn.userId,
  kind: turn.kind,
  status: turn.status,
  jobId: turn.jobId,
  userMessage: turn.userMessage,
  assistantSummary: turn.assistantSummary,
  planId: turn.planId,
  codeGenerationId: turn.codeGenerationId,
  baseRevisionId: turn.baseRevisionId,
  resultRevisionId: turn.resultRevisionId,
  parentTurnId: turn.parentTurnId,
  repairAttempt: turn.repairAttempt,
  turnXmlKey: turn.turnXmlKey,
  failureReason: turn.failureReason,
  errorMessage: turn.errorMessage,
  startedAt: turn.startedAt,
  completedAt: turn.completedAt,
  createdAt: turn.createdAt,
  updatedAt: turn.updatedAt,
};

const revisionColumns = {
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
};

const previewSessionColumns = {
  id: previewSession.id,
  projectId: previewSession.projectId,
  revisionId: previewSession.revisionId,
  status: previewSession.status,
  previewUrl: previewSession.previewUrl,
  lastHeartbeatAt: previewSession.lastHeartbeatAt,
  readyAt: previewSession.readyAt,
  pausedAt: previewSession.pausedAt,
  errorMessage: previewSession.errorMessage,
};

/** The shared client, loaded on first use so importing this module needs no DATABASE_URL. */
async function defaultDatabase(): Promise<Database> {
  return (await import('@repo/database')).db;
}

/** Read-only project queries: explicit columns, owner checks, archived projects hidden. */
export class PostgresProjectReadRepository implements ProjectReadRepository {
  constructor(private readonly database?: Database) {}

  private async getDatabase(): Promise<Database> {
    return this.database ?? (await defaultDatabase());
  }

  /** Project + head revision number + active preview status, for one user, not archived. */
  private async selectProjectsForUser(
    userId: string,
    extraCondition?: SQL
  ): Promise<ProjectListRow[]> {
    const database = await this.getDatabase();
    return database
      .select(projectListColumns)
      .from(project)
      .leftJoin(revision, eq(revision.id, project.headRevisionId))
      .leftJoin(
        previewSession,
        and(
          eq(previewSession.projectId, project.id),
          inArray(previewSession.status, ACTIVE_PREVIEW_STATUSES)
        )
      )
      .where(and(eq(project.userId, userId), isNull(project.archivedAt), extraCondition))
      .orderBy(desc(project.updatedAt));
  }

  async listProjectsForUser(userId: string): Promise<ProjectListRow[]> {
    return this.selectProjectsForUser(userId);
  }

  async findProjectForUser(input: {
    userId: string;
    projectId: string;
  }): Promise<ProjectListRow | null> {
    const [row] = await this.selectProjectsForUser(input.userId, eq(project.id, input.projectId));
    return row ?? null;
  }

  async findDefaultThreadIdForProject(projectId: string): Promise<string | null> {
    const database = await this.getDatabase();
    const [row] = await database
      .select({ id: thread.id })
      .from(thread)
      .where(eq(thread.projectId, projectId))
      .orderBy(asc(thread.createdAt))
      .limit(1);
    return row?.id ?? null;
  }

  async findActivePreviewSessionForProject(projectId: string): Promise<PreviewSessionRow | null> {
    const database = await this.getDatabase();
    const [row] = await database
      .select(previewSessionColumns)
      .from(previewSession)
      .where(
        and(
          eq(previewSession.projectId, projectId),
          inArray(previewSession.status, ACTIVE_PREVIEW_STATUSES)
        )
      )
      .limit(1);
    return row ?? null;
  }

  async listTurnsForProject(input: {
    projectId: string;
    threadId: string | null;
    limit: number;
    before: Date | null;
    beforeTurnId: string | null;
  }): Promise<TurnRow[]> {
    const database = await this.getDatabase();
    const beforeCondition = input.before === null ? undefined : lt(turn.createdAt, input.before);
    // The cursor turn's own (created_at, id) is read inside Postgres, so microsecond timestamps
    // and turns created in the same millisecond never lose or repeat a row between pages. An id
    // that is not a turn of this project matches nothing, so the page is empty.
    const beforeTurnCondition =
      input.beforeTurnId === null
        ? undefined
        : sql`(${turn.createdAt}, ${turn.id}) < (
            select cursor_turn.created_at, cursor_turn.id
            from ${turn} as cursor_turn
            where cursor_turn.id = ${input.beforeTurnId}
              and cursor_turn.project_id = ${input.projectId}
          )`;
    return database
      .select(turnColumns)
      .from(turn)
      .where(
        and(
          eq(turn.projectId, input.projectId),
          input.threadId === null ? undefined : eq(turn.threadId, input.threadId),
          beforeCondition,
          beforeTurnCondition
        )
      )
      .orderBy(desc(turn.createdAt), desc(turn.id))
      .limit(input.limit);
  }

  async listRevisionsForProject(input: {
    projectId: string;
    limit: number;
  }): Promise<RevisionRow[]> {
    const database = await this.getDatabase();
    return database
      .select(revisionColumns)
      .from(revision)
      .where(eq(revision.projectId, input.projectId))
      .orderBy(desc(revision.number))
      .limit(input.limit);
  }

  async findRevisionInProject(input: {
    projectId: string;
    revisionId: string;
  }): Promise<RevisionRow | null> {
    const database = await this.getDatabase();
    const [row] = await database
      .select(revisionColumns)
      .from(revision)
      .where(and(eq(revision.projectId, input.projectId), eq(revision.id, input.revisionId)))
      .limit(1);
    return row ?? null;
  }
}

export const projectReadRepository = new PostgresProjectReadRepository();
