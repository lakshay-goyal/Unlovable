// Built by spec 11 of feature 001-architecture-revamp: an owner asks for a change to their app.
import { randomUUID } from 'node:crypto';

import { logPlanProcess } from '@repo/config/plans';
import { type Clock, type JobQueueProducer, systemClock } from '@repo/pipeline-runtime';
import type {
  CodegenEditJobPayload,
  CodegenJobPayload,
  CreateTurnResponseData,
  ProjectStreamEvent,
} from '@repo/types';

import { ConflictError, NotFoundError, ServiceUnavailableError } from '../../../errors/api-error';
import { backendEventPublisher } from '../../../shared/events/backend-event-publisher';
import { codegenJobQueue } from '../../../shared/queues/backend-job-queues';
import { assertUserCanStartAnotherGeneration } from '../../limits/services/user-generation-quota.service';
import {
  ActiveTurnAlreadyExistsError,
  mapTurnRowToSummary,
  type ProjectTurnsRepository,
  projectTurnsRepository,
  type ThreadRow,
  type TurnRow,
} from '../repositories/project-turns.repository';
import {
  ACTIVE_TURN_CONFLICT_MESSAGE,
  assertProjectHasHeadRevision,
  type ProjectWithHead,
  requireOwnedProjectForTurns,
} from './project-turn-guards';

export type ProjectTurnsServiceDependencies = {
  projectTurnsRepository: ProjectTurnsRepository;
  codegenJobQueue: JobQueueProducer<CodegenJobPayload>;
  eventPublisher: {
    publishProjectEventSafely(event: ProjectStreamEvent): Promise<void>;
  };
  assertUserCanStartAnotherGeneration: (userId: string) => Promise<void>;
  createId: () => string;
  clock: Clock;
};

type CreateEditTurnInput = {
  userId: string;
  projectId: string;
  message: string;
  threadId: string | null;
};

const QUEUE_UNAVAILABLE_TURN_MESSAGE = 'Code generation queue is unavailable.';

function errorMessageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class ProjectTurnsService {
  constructor(private readonly dependencies: ProjectTurnsServiceDependencies) {}

  async createEditTurnForUser(input: CreateEditTurnInput): Promise<CreateTurnResponseData> {
    const userMessage = input.message.trim();
    logPlanProcess('info', 'backend.turns.create.start', {
      userId: input.userId,
      projectId: input.projectId,
    });

    // Step 1: the owner's project; Step 2: it must already have code.
    const project = assertProjectHasHeadRevision(
      await requireOwnedProjectForTurns(this.dependencies.projectTurnsRepository, input)
    );
    const chosenThread = await this.chooseThreadForTurn(project, input.threadId);
    // Step 4: the generation quota (spec 14); its TooManyRequestsError passes through unchanged.
    await this.dependencies.assertUserCanStartAnotherGeneration(input.userId);
    const turn = await this.insertQueuedEditTurn({
      project,
      threadId: chosenThread.id,
      userId: input.userId,
      userMessage,
    });
    await this.enqueueEditJob({ project, turn, userId: input.userId });
    await this.publishTurnQueued(turn);

    logPlanProcess('info', 'backend.turns.create.queued', {
      userId: input.userId,
      projectId: project.id,
      turnId: turn.id,
    });
    // Step 8: the queued turn and where to follow it.
    return {
      turn: mapTurnRowToSummary(turn),
      eventsUrl: `/api/projects/${project.id}/events`,
    };
  }

  // Step 3: an explicit thread must belong to the project; otherwise the oldest thread.
  private async chooseThreadForTurn(
    project: ProjectWithHead,
    threadId: string | null
  ): Promise<ThreadRow> {
    const repository = this.dependencies.projectTurnsRepository;
    const chosenThread = threadId
      ? await repository.findThreadInProject({ projectId: project.id, threadId })
      : await repository.findDefaultThreadForProject(project.id);
    if (!chosenThread) {
      throw new NotFoundError('Thread not found.');
    }
    return chosenThread;
  }

  // Step 5: insert the queued edit turn; the database refuses a second active turn.
  private async insertQueuedEditTurn(input: {
    project: ProjectWithHead;
    threadId: string;
    userId: string;
    userMessage: string;
  }): Promise<TurnRow> {
    try {
      return await this.dependencies.projectTurnsRepository.insertQueuedEditTurn({
        projectId: input.project.id,
        threadId: input.threadId,
        userId: input.userId,
        baseRevisionId: input.project.headRevisionId,
        userMessage: input.userMessage,
        jobId: this.dependencies.createId(),
      });
    } catch (error) {
      if (error instanceof ActiveTurnAlreadyExistsError) {
        logPlanProcess('warn', 'backend.turns.create.conflict', {
          userId: input.userId,
          projectId: input.project.id,
        });
        throw new ConflictError(ACTIVE_TURN_CONFLICT_MESSAGE);
      }
      throw error;
    }
  }

  // Step 6: put the edit job on the codegen stream; a failure frees the slot and answers 503.
  private async enqueueEditJob(input: {
    project: ProjectWithHead;
    turn: TurnRow;
    userId: string;
  }): Promise<void> {
    const payload: CodegenEditJobPayload = {
      kind: 'codegen.edit',
      projectId: input.project.id,
      threadId: input.turn.threadId,
      turnId: input.turn.id,
      userId: input.userId,
      baseRevisionId: input.project.headRevisionId,
      userMessage: input.turn.userMessage,
      techStack: input.project.techStack,
    };
    try {
      await this.dependencies.codegenJobQueue.enqueueJob({ jobId: input.turn.jobId, payload });
    } catch (error) {
      logPlanProcess('error', 'backend.turns.create.enqueue_failed', {
        userId: input.userId,
        projectId: input.project.id,
        turnId: input.turn.id,
        error: errorMessageOf(error),
      });
      await this.markTurnFailedAfterQueueError(input);
      throw new ServiceUnavailableError('Code generation queue is unavailable. Please try again.');
    }
  }

  /** The failed-status write is best effort: its own error is logged, never returned. */
  private async markTurnFailedAfterQueueError(input: {
    project: ProjectWithHead;
    turn: TurnRow;
    userId: string;
  }): Promise<void> {
    try {
      await this.dependencies.projectTurnsRepository.markTurnAsFailed({
        turnId: input.turn.id,
        reason: 'internal_error',
        message: QUEUE_UNAVAILABLE_TURN_MESSAGE,
      });
    } catch (error) {
      logPlanProcess('error', 'backend.turns.create.enqueue_failed', {
        userId: input.userId,
        projectId: input.project.id,
        turnId: input.turn.id,
        error: errorMessageOf(error),
      });
    }
  }

  // Step 7: tell listeners; the publisher logs and swallows its own failures.
  private async publishTurnQueued(turn: TurnRow): Promise<void> {
    await this.dependencies.eventPublisher.publishProjectEventSafely({
      type: 'turn_queued',
      projectId: turn.projectId,
      turnId: turn.id,
      kind: 'edit',
      createdAt: this.dependencies.clock.now().toISOString(),
    });
  }
}

export const projectTurnsService = new ProjectTurnsService({
  projectTurnsRepository,
  codegenJobQueue,
  eventPublisher: backendEventPublisher,
  assertUserCanStartAnotherGeneration,
  createId: randomUUID,
  clock: systemClock,
});
