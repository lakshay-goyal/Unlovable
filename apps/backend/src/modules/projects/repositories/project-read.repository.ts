import type { db } from '@repo/db';
import { previewSession, project, revision, thread, turn } from '@repo/db/schema';
import type { PreviewSessionStatus, RevisionBuildStatus, RevisionSource } from '@repo/types';
import { and, asc, desc, eq, inArray, isNull, lt, type SQL } from 'drizzle-orm';

export type ProjectListRow = {
  id: string;
  name: string;
  techStack: string;
  headRevisionId: string | null;
  headRevisionNumber: number | null;
  activePreviewStatus: PreviewSessionStatus | null;
  originPlanId: string | null;
  createdAt: Date;
  updatedAt: Date;
};
export type TurnRow = typeof turn.$inferSelect;
export type RevisionRow = {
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
export type PreviewSessionRow = {
  id: string;
  projectId: string;
  revisionId: string | null;
  status: PreviewSessionStatus;
  previewUrl: string | null;
  lastHeartbeatAt: Date | null;
  readyAt: Date | null;
  pausedAt: Date | null;
  errorMessage: string | null;
};

export interface ProjectReadRepository {
  listProjectsForUser(userId: string): Promise<ProjectListRow[]>;
  findProjectForUser(input: { userId: string; projectId: string }): Promise<ProjectListRow | null>;
  findDefaultThreadIdForProject(projectId: string): Promise<string | null>;
  findActivePreviewSessionForProject(projectId: string): Promise<PreviewSessionRow | null>;
  /** Newest first. */
  listTurnsForProject(input: {
    projectId: string;
    threadId: string | null;
    limit: number;
    before: Date | null;
  }): Promise<TurnRow[]>;
  /** Newest revision number first. */
  listRevisionsForProject(input: { projectId: string; limit: number }): Promise<RevisionRow[]>;
  findRevisionInProject(input: {
    projectId: string;
    revisionId: string;
  }): Promise<RevisionRow | null>;
}

type Database = Pick<typeof db, 'select'>;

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
  return (await import('@repo/db')).db;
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
  }): Promise<TurnRow[]> {
    const database = await this.getDatabase();
    // `before` is millisecond-aligned, so a plain compare on the column equals comparing
    // millisecond-truncated values (spec 10 Q9) and keeps turn_project_created_idx usable.
    const beforeCondition = input.before === null ? undefined : lt(turn.createdAt, input.before);
    return database
      .select(turnColumns)
      .from(turn)
      .where(
        and(
          eq(turn.projectId, input.projectId),
          input.threadId === null ? undefined : eq(turn.threadId, input.threadId),
          beforeCondition
        )
      )
      .orderBy(desc(turn.createdAt))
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
