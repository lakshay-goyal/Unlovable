import { getLanguageFromFilePath } from '@repo/generated-artifact-xml';
import { createRevisionStoreFromEnvironment } from '@repo/project-revisions';
import {
  isTechStack,
  type PreviewSessionSummary,
  type ProjectDetailResponseData,
  type ProjectsListResponseData,
  type ProjectSummary,
  type RevisionDiffResponseData,
  type RevisionFilesResponseData,
  type RevisionsListResponseData,
  type RevisionSummary,
  type TurnsListResponseData,
  type TurnSummary,
} from '@repo/shared-types';
import { DEFAULT_LIST_LIMIT, MAX_LIST_LIMIT } from '@repo/utils/constants/services/backend';

import { InternalServerError, NotFoundError } from '../../../errors/api-error';
import {
  projectReadRepository,
  type ProjectReadRepository,
  type TurnRow,
} from '../repositories/project-read.repository';

import type {
  PreviewSessionRow,
  ProjectListRow,
  RevisionRow,
} from '@repo/shared-types/backend/modules/projects/repositories/project-read.repository';
import type { ProjectReadServiceDependencies } from '@repo/shared-types/backend/modules/projects/services/project-read.service';
import type { RevisionStore } from '@repo/shared-types/project-revisions/revision-types';

function toIsoStringOrNull(value: Date | null): string | null {
  return value === null ? null : value.toISOString();
}

/** 1–100; no limit (or a non-number) means the default of 50. */
function clampListLimit(limit: number | null): number {
  if (limit === null || !Number.isFinite(limit)) {
    return DEFAULT_LIST_LIMIT;
  }
  return Math.min(Math.max(Math.trunc(limit), 1), MAX_LIST_LIMIT);
}

function mapProjectRowToSummary(row: ProjectListRow): ProjectSummary {
  // The column is plain text; only known stacks are ever written (spec 00), so anything else is a bug.
  if (!isTechStack(row.techStack)) {
    throw new InternalServerError(`Project ${row.id} has an unknown tech stack.`);
  }
  return {
    id: row.id,
    name: row.name,
    techStack: row.techStack,
    headRevisionId: row.headRevisionId,
    headRevisionNumber: row.headRevisionNumber,
    activePreviewStatus: row.activePreviewStatus,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapTurnRowToSummary(row: TurnRow): TurnSummary {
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
    startedAt: toIsoStringOrNull(row.startedAt),
    completedAt: toIsoStringOrNull(row.completedAt),
  };
}

function mapRevisionRowToSummary(row: RevisionRow): RevisionSummary {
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

function mapPreviewSessionRowToSummary(row: PreviewSessionRow): PreviewSessionSummary {
  return {
    id: row.id,
    projectId: row.projectId,
    revisionId: row.revisionId,
    status: row.status,
    previewUrl: row.previewUrl,
    lastHeartbeatAt: toIsoStringOrNull(row.lastHeartbeatAt),
    readyAt: toIsoStringOrNull(row.readyAt),
    pausedAt: toIsoStringOrNull(row.pausedAt),
    errorMessage: row.errorMessage,
  };
}

/** Reads projects, turns, revisions and revision files for their owner. */
export class ProjectReadService {
  private readonly projectReadRepository: ProjectReadRepository;
  private readonly revisionStore: RevisionStore;
  private readonly getLanguageFromFilePath: (filePath: string) => string;

  constructor(dependencies: ProjectReadServiceDependencies) {
    this.projectReadRepository = dependencies.projectReadRepository;
    this.revisionStore = dependencies.revisionStore;
    this.getLanguageFromFilePath = dependencies.getLanguageFromFilePath;
  }

  async listProjectsForUser(userId: string): Promise<ProjectsListResponseData> {
    const rows = await this.projectReadRepository.listProjectsForUser(userId);
    return { projects: rows.map(mapProjectRowToSummary) };
  }

  async getProjectDetailForUser(input: {
    userId: string;
    projectId: string;
  }): Promise<ProjectDetailResponseData> {
    const projectRow = await this.requireOwnedProjectRow(input);
    const [defaultThreadId, headRevisionRow, activePreviewRow] = await Promise.all([
      this.projectReadRepository.findDefaultThreadIdForProject(projectRow.id),
      projectRow.headRevisionId === null
        ? Promise.resolve(null)
        : this.projectReadRepository.findRevisionInProject({
            projectId: projectRow.id,
            revisionId: projectRow.headRevisionId,
          }),
      this.projectReadRepository.findActivePreviewSessionForProject(projectRow.id),
    ]);

    if (defaultThreadId === null) {
      // Every project is created with its thread in one transaction (spec 00), so this is a bug.
      throw new InternalServerError(`Project ${projectRow.id} has no thread.`);
    }

    return {
      project: {
        ...mapProjectRowToSummary(projectRow),
        defaultThreadId,
        originPlanId: projectRow.originPlanId,
        headRevision: headRevisionRow === null ? null : mapRevisionRowToSummary(headRevisionRow),
        activePreview:
          activePreviewRow === null ? null : mapPreviewSessionRowToSummary(activePreviewRow),
      },
    };
  }

  async listTurnsForUser(input: {
    userId: string;
    projectId: string;
    threadId: string | null;
    limit: number | null;
    before: string | null;
    beforeTurnId: string | null;
  }): Promise<TurnsListResponseData> {
    await this.requireOwnedProjectRow(input);
    const limit = clampListLimit(input.limit);
    // One extra row tells whether an older page exists without a second query.
    const rows = await this.projectReadRepository.listTurnsForProject({
      projectId: input.projectId,
      threadId: input.threadId,
      limit: limit + 1,
      before: input.before === null ? null : new Date(input.before),
      beforeTurnId: input.beforeTurnId,
    });
    const newestFirst = rows.slice(0, limit);
    const hasOlderTurns = rows.length > limit;
    const nextBeforeTurnId = hasOlderTurns ? (newestFirst.at(-1)?.id ?? null) : null;

    // Queried newest first so paging is cheap; shown oldest first.
    return { turns: [...newestFirst].reverse().map(mapTurnRowToSummary), nextBeforeTurnId };
  }

  async listRevisionsForUser(input: {
    userId: string;
    projectId: string;
    limit: number | null;
  }): Promise<RevisionsListResponseData> {
    await this.requireOwnedProjectRow(input);
    const rows = await this.projectReadRepository.listRevisionsForProject({
      projectId: input.projectId,
      limit: clampListLimit(input.limit),
    });
    return { revisions: rows.map(mapRevisionRowToSummary) };
  }

  async getRevisionFilesForUser(input: {
    userId: string;
    projectId: string;
    revisionId: string;
  }): Promise<RevisionFilesResponseData> {
    await this.requireOwnedProjectRow(input);
    const revisionRow = await this.requireRevisionInProject(input);
    const storedFiles = await this.revisionStore.loadRevisionFiles({
      projectId: input.projectId,
      revisionId: input.revisionId,
    });

    const files = storedFiles
      .map((file) => ({
        path: file.path,
        content: file.content,
        language: this.getLanguageFromFilePath(file.path),
      }))
      .sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));

    return { revision: mapRevisionRowToSummary(revisionRow), files };
  }

  async getRevisionDiffForUser(input: {
    userId: string;
    projectId: string;
    revisionId: string;
  }): Promise<RevisionDiffResponseData> {
    await this.requireOwnedProjectRow(input);
    const revisionRow = await this.requireRevisionInProject(input);
    if (revisionRow.parentRevisionId === null) {
      return { revisionId: revisionRow.id, patch: null };
    }

    const patch = await this.revisionStore.loadRevisionPatch({
      projectId: input.projectId,
      revisionId: input.revisionId,
    });
    return { revisionId: revisionRow.id, patch };
  }

  /** Guard for routes outside this service (the events stream): same 404 rule as every read. */
  async requireReadableProjectForUser(input: { userId: string; projectId: string }): Promise<void> {
    await this.requireOwnedProjectRow(input);
  }

  /** Missing, archived and another user's projects all answer 404. */
  private async requireOwnedProjectRow(input: {
    userId: string;
    projectId: string;
  }): Promise<ProjectListRow> {
    const projectRow = await this.projectReadRepository.findProjectForUser({
      userId: input.userId,
      projectId: input.projectId,
    });
    if (projectRow === null) {
      throw new NotFoundError('Project not found.');
    }
    return projectRow;
  }

  private async requireRevisionInProject(input: {
    projectId: string;
    revisionId: string;
  }): Promise<RevisionRow> {
    const revisionRow = await this.projectReadRepository.findRevisionInProject({
      projectId: input.projectId,
      revisionId: input.revisionId,
    });
    if (revisionRow === null) {
      throw new NotFoundError('Revision not found.');
    }
    return revisionRow;
  }
}

export const projectReadService = new ProjectReadService({
  projectReadRepository,
  revisionStore: createRevisionStoreFromEnvironment(),
  getLanguageFromFilePath,
});
