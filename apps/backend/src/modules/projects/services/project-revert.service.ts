// Built by spec 11 of feature 001-architecture-revamp: an owner goes back to an earlier version.
// A revert is a new revision that copies an older one; no worker is involved (decisions.md D16).
// Built by spec 11 of feature 001-architecture-revamp: an owner goes back to an earlier version.
// A revert is a new revision that copies an older one; no worker is involved (decisions.md D16).
// Built by spec 11 of feature 001-architecture-revamp: an owner goes back to an earlier version.
// A revert is a new revision that copies an older one; no worker is involved (decisions.md D16).
// Built by spec 11 of feature 001-architecture-revamp: an owner goes back to an earlier version.
// A revert is a new revision that copies an older one; no worker is involved (decisions.md D16).
import { randomUUID } from 'node:crypto';

import { systemClock } from '@repo/durable-job-runtime';
import {
  createRevisionStoreFromEnvironment,
  EmptyRevisionError,
  RevisionConflictError,
} from '@repo/project-revisions';
import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { buildPreviewEnsureJobId, PREVIEW_ENSURE_DEDUPLICATE_SECONDS } from '@repo/utils/constants';
import { ALREADY_CURRENT_MESSAGE } from '@repo/utils/constants/services/backend';

import { ConflictError, NotFoundError } from '../../../errors/api-error';
import { backendEventPublisher } from '../../../shared/events/backend-event-publisher';
import { previewJobQueue } from '../../../shared/queues/backend-job-queues';
import {
  ActiveTurnAlreadyExistsError,
  mapTurnRowToSummary,
  projectTurnsRepository,
} from '../repositories/project-turns.repository';

import {
  ACTIVE_TURN_CONFLICT_MESSAGE,
  assertProjectHasHeadRevision,
  requireOwnedProjectForTurns,
} from './project-turn-guards';

import type {
  PreviewEnsureJobPayload,
  RevertRevisionResponseData,
  RevisionSummary,
  TurnFailureReason,
} from '@repo/shared-types';
import type {
  RevisionInProjectRow,
  TurnRow,
} from '@repo/shared-types/backend/modules/projects/repositories/project-turns.repository';
import type {
  ProjectRevertServiceDependencies,
  RevertInput,
} from '@repo/shared-types/backend/modules/projects/services/project-revert.service';
import type { ProjectWithHead } from '@repo/shared-types/backend/modules/projects/services/project-turn-guards';
import type {
  CommittedRevision,
  RevisionFile,
} from '@repo/shared-types/project-revisions/revision-types';

function errorMessageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class ProjectRevertService {
  constructor(private readonly dependencies: ProjectRevertServiceDependencies) {}

  async revertProjectToRevisionForUser(input: RevertInput): Promise<RevertRevisionResponseData> {
    logGenerationPipelineEvent('info', 'backend.turns.revert.start', {
      userId: input.userId,
      projectId: input.projectId,
      revisionId: input.revisionId,
    });

    // Step 1: the owner's project, which must already have code.
    const project = assertProjectHasHeadRevision(
      await requireOwnedProjectForTurns(this.dependencies.projectTurnsRepository, input)
    );
    const target = await this.findTargetRevision(project, input.revisionId);
    assertRevisionIsNotAlreadyHead(project, target);
    const turn = await this.insertRunningRevertTurn({ project, target, userId: input.userId });
    const files = await this.loadTargetFiles({ project, target, turn, userId: input.userId });
    const committed = await this.commitRevertRevision({
      project,
      turn,
      files,
      userId: input.userId,
    });
    const completedTurn = await this.completeTurn({
      project,
      turn,
      target,
      committed,
      userId: input.userId,
    });

    logGenerationPipelineEvent('info', 'backend.turns.revert.committed', {
      userId: input.userId,
      projectId: project.id,
      turnId: turn.id,
      revisionId: committed.revisionId,
    });
    await this.publishRevertEvents({ project, turn, target, committed });
    await this.enqueuePreviewOfNewRevision({ project, turn, committed, userId: input.userId });

    // Step 10: the turn and the revision built from what was committed.
    return {
      turn: mapTurnRowToSummary(completedTurn),
      revision: this.buildRevisionSummary({ project, turn, committed }),
    };
  }

  // Step 2: the target must be a revision of this project.
  private async findTargetRevision(
    project: ProjectWithHead,
    revisionId: string
  ): Promise<RevisionInProjectRow> {
    const target = await this.dependencies.projectTurnsRepository.findRevisionInProject({
      projectId: project.id,
      revisionId,
    });
    if (!target) {
      throw new NotFoundError('Revision not found.');
    }
    return target;
  }

  // Step 4: insert the running revert turn on the default thread; the database refuses a second active turn.
  private async insertRunningRevertTurn(input: {
    project: ProjectWithHead;
    target: RevisionInProjectRow;
    userId: string;
  }): Promise<TurnRow> {
    const repository = this.dependencies.projectTurnsRepository;
    const defaultThread = await repository.findDefaultThreadForProject(input.project.id);
    if (!defaultThread) {
      throw new NotFoundError('Thread not found.');
    }
    try {
      return await repository.insertRunningRevertTurn({
        projectId: input.project.id,
        threadId: defaultThread.id,
        userId: input.userId,
        baseRevisionId: input.project.headRevisionId,
        userMessage: `Revert to revision #${input.target.number}`,
        jobId: this.dependencies.createId(),
      });
    } catch (error) {
      if (error instanceof ActiveTurnAlreadyExistsError) {
        logGenerationPipelineEvent('warn', 'backend.turns.revert.conflict', {
          userId: input.userId,
          projectId: input.project.id,
          revisionId: input.target.id,
        });
        throw new ConflictError(ACTIVE_TURN_CONFLICT_MESSAGE);
      }
      throw error;
    }
  }

  // Step 5: read the older revision's files; a failure ends the turn and is rethrown (500).
  private async loadTargetFiles(input: {
    project: ProjectWithHead;
    target: RevisionInProjectRow;
    turn: TurnRow;
    userId: string;
  }): Promise<RevisionFile[]> {
    try {
      return await this.dependencies.revisionStore.loadRevisionFiles({
        projectId: input.project.id,
        revisionId: input.target.id,
      });
    } catch (error) {
      await this.markTurnFailed(
        { ...input, reason: 'internal_error', message: 'Revert failed.' },
        error
      );
      throw error;
    }
  }

  // Step 6: commit the files as a new revision on top of HEAD.
  private async commitRevertRevision(input: {
    project: ProjectWithHead;
    turn: TurnRow;
    files: RevisionFile[];
    userId: string;
  }): Promise<CommittedRevision> {
    try {
      return await this.dependencies.revisionStore.commitRevision({
        projectId: input.project.id,
        turnId: input.turn.id,
        parentRevisionId: input.project.headRevisionId,
        source: 'revert',
        techStack: input.project.techStack,
        title: input.project.name,
        files: input.files,
      });
    } catch (error) {
      if (error instanceof RevisionConflictError) {
        await this.markTurnFailed(
          { ...input, reason: 'conflict', message: 'The project changed while reverting.' },
          error
        );
        throw new ConflictError('The project changed while reverting. Reload and try again.');
      }
      if (error instanceof EmptyRevisionError) {
        await this.markTurnFailed(
          { ...input, reason: 'no_changes', message: ALREADY_CURRENT_MESSAGE },
          error
        );
        throw new ConflictError(ALREADY_CURRENT_MESSAGE);
      }
      await this.markTurnFailed(
        { ...input, reason: 'internal_error', message: 'Revert failed.' },
        error
      );
      throw error;
    }
  }

  /** Frees the one-active-turn slot; its own error is logged so the caller sees the first error. */
  private async markTurnFailed(
    input: {
      project: ProjectWithHead;
      turn: TurnRow;
      userId: string;
      reason: TurnFailureReason;
      message: string;
    },
    cause: unknown
  ): Promise<void> {
    logGenerationPipelineEvent('error', 'backend.turns.revert.failed', {
      userId: input.userId,
      projectId: input.project.id,
      turnId: input.turn.id,
      reason: input.reason,
      error: errorMessageOf(cause),
    });
    try {
      await this.dependencies.projectTurnsRepository.markTurnAsFailed({
        turnId: input.turn.id,
        reason: input.reason,
        message: input.message,
      });
    } catch (error) {
      logGenerationPipelineEvent('error', 'backend.turns.revert.failed', {
        userId: input.userId,
        projectId: input.project.id,
        turnId: input.turn.id,
        error: errorMessageOf(error),
      });
    }
  }

  // Step 7: complete the turn; if it was finished elsewhere or the write fails, HEAD already moved, so carry on.
  private async completeTurn(input: {
    project: ProjectWithHead;
    turn: TurnRow;
    target: RevisionInProjectRow;
    committed: CommittedRevision;
    userId: string;
  }): Promise<TurnRow> {
    try {
      const completed = await this.dependencies.projectTurnsRepository.markTurnAsCompleted({
        turnId: input.turn.id,
        resultRevisionId: input.committed.revisionId,
        assistantSummary: `Reverted to revision #${input.target.number}.`,
      });
      return completed ?? input.turn;
    } catch (error) {
      logGenerationPipelineEvent('error', 'backend.turns.revert.failed', {
        userId: input.userId,
        projectId: input.project.id,
        turnId: input.turn.id,
        revisionId: input.committed.revisionId,
        error: errorMessageOf(error),
      });
      return input.turn;
    }
  }

  // Step 8: revision_committed, then turn_completed; the publisher swallows its own failures.
  private async publishRevertEvents(input: {
    project: ProjectWithHead;
    turn: TurnRow;
    target: RevisionInProjectRow;
    committed: CommittedRevision;
  }): Promise<void> {
    const createdAt = this.dependencies.clock.now().toISOString();
    await this.dependencies.eventPublisher.publishProjectEventSafely({
      type: 'revision_committed',
      projectId: input.project.id,
      turnId: input.turn.id,
      revisionId: input.committed.revisionId,
      revisionNumber: input.committed.revisionNumber,
      source: 'revert',
      fileCount: input.committed.fileCount,
      changedPaths: input.committed.changedPaths,
      createdAt,
    });
    await this.dependencies.eventPublisher.publishProjectEventSafely({
      type: 'turn_completed',
      projectId: input.project.id,
      turnId: input.turn.id,
      revisionId: input.committed.revisionId,
      summary: `Reverted to revision #${input.target.number}.`,
      createdAt,
    });
  }

  // Step 9: ask the Preview Manager to show the new revision; a failure is logged (D7: the heartbeat reconciles).
  private async enqueuePreviewOfNewRevision(input: {
    project: ProjectWithHead;
    turn: TurnRow;
    committed: CommittedRevision;
    userId: string;
  }): Promise<void> {
    const payload: PreviewEnsureJobPayload = {
      kind: 'preview.ensure',
      projectId: input.project.id,
      userId: input.userId,
      revisionId: input.committed.revisionId,
      triggeredByTurnId: null,
      reason: 'revision_committed',
    };
    try {
      await this.dependencies.previewJobQueue.enqueueJob({
        jobId: buildPreviewEnsureJobId(input.project.id, input.committed.revisionId),
        deduplicateForSeconds: PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
        payload,
      });
    } catch (error) {
      logGenerationPipelineEvent('error', 'backend.turns.revert.preview_enqueue_failed', {
        userId: input.userId,
        projectId: input.project.id,
        turnId: input.turn.id,
        revisionId: input.committed.revisionId,
        error: errorMessageOf(error),
      });
    }
  }

  private buildRevisionSummary(input: {
    project: ProjectWithHead;
    turn: TurnRow;
    committed: CommittedRevision;
  }): RevisionSummary {
    return {
      id: input.committed.revisionId,
      projectId: input.project.id,
      number: input.committed.revisionNumber,
      parentRevisionId: input.project.headRevisionId,
      turnId: input.turn.id,
      source: 'revert',
      fileCount: input.committed.fileCount,
      bytes: input.committed.bytes,
      sha256: input.committed.sha256,
      buildStatus: 'unknown',
      createdAt: this.dependencies.clock.now().toISOString(),
    };
  }
}

// Step 3: going back to the current version would change nothing.
function assertRevisionIsNotAlreadyHead(
  project: ProjectWithHead,
  target: RevisionInProjectRow
): void {
  if (target.id === project.headRevisionId) {
    throw new ConflictError(ALREADY_CURRENT_MESSAGE);
  }
}

export const projectRevertService = new ProjectRevertService({
  projectTurnsRepository,
  revisionStore: createRevisionStoreFromEnvironment(),
  previewJobQueue,
  eventPublisher: backendEventPublisher,
  createId: randomUUID,
  clock: systemClock,
});
