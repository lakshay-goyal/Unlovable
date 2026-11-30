import {
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
  TooManyRequestsError,
} from 'backend/src/errors/api-error.ts';
import { ProjectTurnsService } from 'backend/src/modules/projects/services/project-turns.service.ts';
import { describe, expect, test } from 'bun:test';

import { FakeClock, InMemoryJobQueueProducer } from '../../../../durable-job-runtime/testing';
import { InMemoryProjectTurnsRepository } from '../repositories/__fixtures__/in-memory-project-turns-repository';

import type { CodegenJobPayload, ProjectStreamEvent } from '@repo/shared-types';
import type {
  EnqueueJobInput,
  JobQueueProducer,
} from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

const ownerId = 'user-owner';
const projectId = 'project-1';
const otherProjectId = 'project-2';
const headRevisionId = 'rev_4';
const now = new Date('2026-11-28T10:00:00.000Z');

class RecordingEventPublisher {
  readonly events: ProjectStreamEvent[] = [];
  failEveryPublish = false;

  async publishProjectEventSafely(event: ProjectStreamEvent): Promise<void> {
    // Like the real publisher: a failure is swallowed, never thrown.
    if (this.failEveryPublish) return;
    this.events.push(event);
  }
}

class FailingJobQueue implements JobQueueProducer<CodegenJobPayload> {
  async enqueueJob(_input: EnqueueJobInput<CodegenJobPayload>): Promise<never> {
    throw new Error('redis is down');
  }
}

function buildScenario(
  options: {
    headRevisionId?: string | null;
    codegenJobQueue?: JobQueueProducer<CodegenJobPayload>;
    assertUserCanStartAnotherGeneration?: (userId: string) => Promise<void>;
  } = {}
) {
  const clock = new FakeClock(now);
  const repository = new InMemoryProjectTurnsRepository(clock);
  repository.addProject({
    id: projectId,
    userId: ownerId,
    techStack: 'reactjs',
    headRevisionId: options.headRevisionId === undefined ? headRevisionId : options.headRevisionId,
    name: 'Todo app',
  });
  repository.addProject({
    id: otherProjectId,
    userId: ownerId,
    techStack: 'nextjs',
    headRevisionId: 'rev_9',
    name: 'Other app',
  });
  repository.addThread({
    id: 'thread-old',
    projectId,
    createdAt: new Date('2026-11-01T00:00:00.000Z'),
  });
  repository.addThread({
    id: 'thread-new',
    projectId,
    createdAt: new Date('2026-11-20T00:00:00.000Z'),
  });
  repository.addThread({ id: 'thread-of-other-project', projectId: otherProjectId });

  const jobQueue = new InMemoryJobQueueProducer<CodegenJobPayload>();
  const eventPublisher = new RecordingEventPublisher();
  let nextId = 1;
  const service = new ProjectTurnsService({
    projectTurnsRepository: repository,
    codegenJobQueue: options.codegenJobQueue ?? jobQueue,
    eventPublisher,
    assertUserCanStartAnotherGeneration:
      options.assertUserCanStartAnotherGeneration ?? (async () => undefined),
    createId: () => `job-${nextId++}`,
    clock,
  });
  return { service, repository, jobQueue, eventPublisher };
}

async function caughtErrorOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {
      throw new Error('expected the call to fail');
    },
    (error: unknown) => error
  );
}

describe('ProjectTurnsService.createEditTurnForUser', () => {
  // TP01 (R1)
  test('TP01 an owner change request queues an edit turn on HEAD, enqueues codegen.edit and publishes turn_queued', async () => {
    const { service, repository, jobQueue, eventPublisher } = buildScenario();

    const result = await service.createEditTurnForUser({
      userId: ownerId,
      projectId,
      message: '  Make the header blue  ',
      threadId: null,
    });

    expect(result.eventsUrl).toBe(`/api/projects/${projectId}/events`);
    expect(result.turn).toMatchObject({
      projectId,
      threadId: 'thread-old',
      kind: 'edit',
      status: 'queued',
      userMessage: 'Make the header blue',
      baseRevisionId: headRevisionId,
      resultRevisionId: null,
      failureReason: null,
      createdAt: now.toISOString(),
      completedAt: null,
    });

    const stored = repository.turnsOfProject(projectId);
    expect(stored).toHaveLength(1);
    expect(stored[0]?.jobId).toBe('job-1');
    expect(stored[0]?.userId).toBe(ownerId);

    expect(jobQueue.enqueuedJobs).toHaveLength(1);
    expect(jobQueue.enqueuedJobs[0]?.jobId).toBe('job-1');
    expect(jobQueue.enqueuedJobs[0]?.payload).toEqual({
      kind: 'codegen.edit',
      projectId,
      threadId: 'thread-old',
      turnId: result.turn.id,
      userId: ownerId,
      baseRevisionId: headRevisionId,
      userMessage: 'Make the header blue',
      techStack: 'reactjs',
    });

    expect(eventPublisher.events).toEqual([
      {
        type: 'turn_queued',
        projectId,
        turnId: result.turn.id,
        kind: 'edit',
        createdAt: now.toISOString(),
      },
    ]);
  });

  // TP02 (R2, E3)
  test('TP02 a project without a head revision answers the no-code-yet conflict and inserts nothing', async () => {
    const { service, repository, jobQueue } = buildScenario({ headRevisionId: null });

    const error = await caughtErrorOf(
      service.createEditTurnForUser({ userId: ownerId, projectId, message: 'Hi', threadId: null })
    );

    expect(error).toBeInstanceOf(ConflictError);
    expect((error as Error).message).toBe(
      'The project has no code yet. Wait for the first generation to finish.'
    );
    expect(repository.turnsOfProject(projectId)).toHaveLength(0);
    expect(jobQueue.enqueuedJobs).toHaveLength(0);
  });

  // TP03 (R3, E5)
  test('TP03 a thread of another project answers Thread not found and inserts nothing', async () => {
    const { service, repository } = buildScenario();

    const error = await caughtErrorOf(
      service.createEditTurnForUser({
        userId: ownerId,
        projectId,
        message: 'Change it',
        threadId: 'thread-of-other-project',
      })
    );

    expect(error).toBeInstanceOf(NotFoundError);
    expect((error as Error).message).toBe('Thread not found.');
    expect(repository.turnsOfProject(projectId)).toHaveLength(0);
  });

  test('TP03 an explicit thread of the project is used; no thread id uses the oldest thread', async () => {
    const explicit = buildScenario();
    const withThread = await explicit.service.createEditTurnForUser({
      userId: ownerId,
      projectId,
      message: 'Change it',
      threadId: 'thread-new',
    });
    expect(withThread.turn.threadId).toBe('thread-new');

    const defaulted = buildScenario();
    const withoutThread = await defaulted.service.createEditTurnForUser({
      userId: ownerId,
      projectId,
      message: 'Change it',
      threadId: null,
    });
    expect(withoutThread.turn.threadId).toBe('thread-old');
  });

  // TP04 (R4, E2)
  test('TP04 a second request while a turn is queued answers the in-progress conflict', async () => {
    const { service, repository, jobQueue } = buildScenario();
    await service.createEditTurnForUser({
      userId: ownerId,
      projectId,
      message: 'First change',
      threadId: null,
    });

    const error = await caughtErrorOf(
      service.createEditTurnForUser({
        userId: ownerId,
        projectId,
        message: 'Second change',
        threadId: null,
      })
    );

    expect(error).toBeInstanceOf(ConflictError);
    expect((error as Error).message).toBe(
      'The project already has a change in progress. Wait for it to finish.'
    );
    expect(repository.turnsOfProject(projectId)).toHaveLength(1);
    expect(jobQueue.enqueuedJobs).toHaveLength(1);
  });

  // TP05 (R5, E6)
  test('TP05 a user over quota gets the same TooManyRequestsError and no turn is inserted', async () => {
    const quotaError = new TooManyRequestsError('You already have 2 generations running.', 30);
    const { service, repository, jobQueue } = buildScenario({
      assertUserCanStartAnotherGeneration: async () => {
        throw quotaError;
      },
    });

    const error = await caughtErrorOf(
      service.createEditTurnForUser({ userId: ownerId, projectId, message: 'Hi', threadId: null })
    );

    expect(error).toBe(quotaError);
    expect(repository.turnsOfProject(projectId)).toHaveLength(0);
    expect(jobQueue.enqueuedJobs).toHaveLength(0);
  });

  // TP06 (R6, E4)
  test('TP06 a failing queue marks the turn failed internal_error and answers service unavailable', async () => {
    const { service, repository } = buildScenario({ codegenJobQueue: new FailingJobQueue() });

    const error = await caughtErrorOf(
      service.createEditTurnForUser({ userId: ownerId, projectId, message: 'Hi', threadId: null })
    );

    expect(error).toBeInstanceOf(ServiceUnavailableError);
    expect((error as Error).message).toBe(
      'Code generation queue is unavailable. Please try again.'
    );
    const [stored] = repository.turnsOfProject(projectId);
    expect(stored?.status).toBe('failed');
    expect(stored?.failureReason).toBe('internal_error');
    expect(stored?.errorMessage).toBe('Code generation queue is unavailable.');
  });

  test('TP06 after a queue failure the slot is free for the next change', async () => {
    const failing = new FailingJobQueue();
    const scenario = buildScenario({ codegenJobQueue: failing });
    await caughtErrorOf(
      scenario.service.createEditTurnForUser({
        userId: ownerId,
        projectId,
        message: 'Hi',
        threadId: null,
      })
    );

    // A second attempt reaches the queue again (not the active-turn conflict).
    const error = await caughtErrorOf(
      scenario.service.createEditTurnForUser({
        userId: ownerId,
        projectId,
        message: 'Hi again',
        threadId: null,
      })
    );
    expect(error).toBeInstanceOf(ServiceUnavailableError);
    expect(scenario.repository.turnsOfProject(projectId)).toHaveLength(2);
  });

  // TP07 (R7)
  test('TP07 a failing event stream does not fail the request', async () => {
    const { service, eventPublisher, jobQueue } = buildScenario();
    eventPublisher.failEveryPublish = true;

    const result = await service.createEditTurnForUser({
      userId: ownerId,
      projectId,
      message: 'Hi',
      threadId: null,
    });

    expect(result.turn.status).toBe('queued');
    expect(jobQueue.enqueuedJobs).toHaveLength(1);
  });

  // TP19 (R6) — edge case: the failed-status write itself throws
  test('TP19 when the queue and the failed-status write both throw the caller still gets service unavailable', async () => {
    const scenario = buildScenario({ codegenJobQueue: new FailingJobQueue() });
    scenario.repository.markTurnAsFailed = async () => {
      throw new Error('postgres is down too');
    };

    const error = await caughtErrorOf(
      scenario.service.createEditTurnForUser({
        userId: ownerId,
        projectId,
        message: 'Hi',
        threadId: null,
      })
    );

    expect(error).toBeInstanceOf(ServiceUnavailableError);
    expect((error as Error).message).toBe(
      'Code generation queue is unavailable. Please try again.'
    );
  });

  // TP16 (R13) — the ownership rule the controller relies on
  test('TP16 a project of another user or an archived project answers Project not found', async () => {
    const { service, repository } = buildScenario();
    repository.addProject({
      id: 'project-archived',
      userId: ownerId,
      techStack: 'reactjs',
      headRevisionId: 'rev_1',
      name: 'Old',
      archived: true,
    });

    for (const input of [
      { userId: 'user-stranger', projectId },
      { userId: ownerId, projectId: 'project-archived' },
      { userId: ownerId, projectId: 'project-missing' },
    ]) {
      const error = await caughtErrorOf(
        service.createEditTurnForUser({ ...input, message: 'Hi', threadId: null })
      );
      expect(error).toBeInstanceOf(NotFoundError);
      expect((error as Error).message).toBe('Project not found.');
    }
  });
});
