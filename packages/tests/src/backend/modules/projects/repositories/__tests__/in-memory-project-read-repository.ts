// In-memory ProjectReadRepository for service and controller tests (spec 10 of feature
// 001-architecture-revamp). It follows the documented SQL: owner + not archived, newest
// updatedAt first, turns/revisions newest first with LIMIT, active preview = creating|ready|paused.
// In-memory ProjectReadRepository for service and controller tests (spec 10 of feature
// 001-architecture-revamp). It follows the documented SQL: owner + not archived, newest
// updatedAt first, turns/revisions newest first with LIMIT, active preview = creating|ready|paused.
// In-memory ProjectReadRepository for service and controller tests (spec 10 of feature
// 001-architecture-revamp). It follows the documented SQL: owner + not archived, newest
// updatedAt first, turns/revisions newest first with LIMIT, active preview = creating|ready|paused.
// In-memory ProjectReadRepository for service and controller tests (spec 10 of feature
// 001-architecture-revamp). It follows the documented SQL: owner + not archived, newest
// updatedAt first, turns/revisions newest first with LIMIT, active preview = creating|ready|paused.
import type { PreviewSessionStatus } from '@repo/shared-types';
import type {
  PreviewSessionRow,
  ProjectListRow,
  RevisionRow,
} from '@repo/shared-types/backend/modules/projects/repositories/project-read.repository';
import type {
  ProjectReadRepository,
  TurnRow,
} from 'backend/src/modules/projects/repositories/project-read.repository.ts';

export type StoredProject = Omit<ProjectListRow, 'headRevisionNumber' | 'activePreviewStatus'> & {
  userId: string;
  archivedAt: Date | null;
};
export type StoredThread = { id: string; projectId: string; createdAt: Date };

const activePreviewStatuses: PreviewSessionStatus[] = ['creating', 'ready', 'paused'];

export class InMemoryProjectReadRepository implements ProjectReadRepository {
  readonly projects: StoredProject[] = [];
  readonly threads: StoredThread[] = [];
  readonly turns: TurnRow[] = [];
  readonly revisions: RevisionRow[] = [];
  readonly previewSessions: PreviewSessionRow[] = [];

  async listProjectsForUser(userId: string): Promise<ProjectListRow[]> {
    return this.projects
      .filter((stored) => stored.userId === userId && stored.archivedAt === null)
      .sort((left, right) => right.updatedAt.getTime() - left.updatedAt.getTime())
      .map((stored) => this.toListRow(stored));
  }

  async findProjectForUser(input: {
    userId: string;
    projectId: string;
  }): Promise<ProjectListRow | null> {
    const rows = await this.listProjectsForUser(input.userId);
    return rows.find((row) => row.id === input.projectId) ?? null;
  }

  async findDefaultThreadIdForProject(projectId: string): Promise<string | null> {
    const oldest = this.threads
      .filter((stored) => stored.projectId === projectId)
      .sort((left, right) => left.createdAt.getTime() - right.createdAt.getTime())[0];
    return oldest?.id ?? null;
  }

  async findActivePreviewSessionForProject(projectId: string): Promise<PreviewSessionRow | null> {
    return (
      this.previewSessions.find(
        (session) =>
          session.projectId === projectId && activePreviewStatuses.includes(session.status)
      ) ?? null
    );
  }

  async listTurnsForProject(input: {
    projectId: string;
    threadId: string | null;
    limit: number;
    before: Date | null;
    beforeTurnId: string | null;
  }): Promise<TurnRow[]> {
    // Same order as Postgres: (createdAt, id) descending.
    const isOlder = (row: TurnRow, than: TurnRow) =>
      row.createdAt.getTime() < than.createdAt.getTime() ||
      (row.createdAt.getTime() === than.createdAt.getTime() && row.id < than.id);
    const cursorTurn =
      input.beforeTurnId === null
        ? null
        : this.turns.find(
            (row) => row.id === input.beforeTurnId && row.projectId === input.projectId
          );
    if (cursorTurn === undefined) return [];

    return this.turns
      .filter((row) => row.projectId === input.projectId)
      .filter((row) => input.threadId === null || row.threadId === input.threadId)
      .filter((row) => input.before === null || row.createdAt.getTime() < input.before.getTime())
      .filter((row) => cursorTurn === null || isOlder(row, cursorTurn))
      .sort((left, right) => (isOlder(left, right) ? 1 : isOlder(right, left) ? -1 : 0))
      .slice(0, input.limit);
  }

  async listRevisionsForProject(input: {
    projectId: string;
    limit: number;
  }): Promise<RevisionRow[]> {
    return this.revisions
      .filter((row) => row.projectId === input.projectId)
      .sort((left, right) => right.number - left.number)
      .slice(0, input.limit);
  }

  async findRevisionInProject(input: {
    projectId: string;
    revisionId: string;
  }): Promise<RevisionRow | null> {
    return (
      this.revisions.find(
        (row) => row.projectId === input.projectId && row.id === input.revisionId
      ) ?? null
    );
  }

  private toListRow(stored: StoredProject): ProjectListRow {
    const head = this.revisions.find((row) => row.id === stored.headRevisionId) ?? null;
    const preview =
      this.previewSessions.find(
        (session) =>
          session.projectId === stored.id && activePreviewStatuses.includes(session.status)
      ) ?? null;
    return {
      id: stored.id,
      name: stored.name,
      techStack: stored.techStack,
      headRevisionId: stored.headRevisionId,
      headRevisionNumber: head?.number ?? null,
      activePreviewStatus: preview?.status ?? null,
      originPlanId: stored.originPlanId,
      createdAt: stored.createdAt,
      updatedAt: stored.updatedAt,
    };
  }
}
