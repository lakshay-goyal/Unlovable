import type {
  PreviewSessionStatus,
  RevisionBuildStatus,
  RevisionSource,
} from '../../../../projects';
import type { db } from '@repo/database';
import type { turn } from '@repo/database/schema';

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

export type TurnRow = typeof turn.$inferSelect;

export interface ProjectReadRepository {
  listProjectsForUser(userId: string): Promise<ProjectListRow[]>;
  findProjectForUser(input: { userId: string; projectId: string }): Promise<ProjectListRow | null>;
  findDefaultThreadIdForProject(projectId: string): Promise<string | null>;
  findActivePreviewSessionForProject(projectId: string): Promise<PreviewSessionRow | null>;
  /** Newest first; turns created in the same instant are ordered by id, newest-first too. */
  listTurnsForProject(input: {
    projectId: string;
    threadId: string | null;
    limit: number;
    before: Date | null;
    /** Only turns strictly older than this turn of the project, comparing (createdAt, id). */
    beforeTurnId: string | null;
  }): Promise<TurnRow[]>;
  /** Newest revision number first. */
  listRevisionsForProject(input: { projectId: string; limit: number }): Promise<RevisionRow[]>;
  findRevisionInProject(input: {
    projectId: string;
    revisionId: string;
  }): Promise<RevisionRow | null>;
}
export type Database = Pick<typeof db, 'select'>;
