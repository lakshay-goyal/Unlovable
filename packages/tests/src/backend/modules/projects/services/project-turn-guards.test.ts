import { InternalServerError } from 'backend/src/errors/api-error.ts';
import { ProjectRevertService } from 'backend/src/modules/projects/services/project-revert.service.ts';
import { assertProjectHasHeadRevision } from 'backend/src/modules/projects/services/project-turn-guards.ts';
import { ProjectTurnsService } from 'backend/src/modules/projects/services/project-turns.service.ts';
import { describe, expect, test } from 'bun:test';

import { FakeClock, InMemoryJobQueueProducer } from '../../../../durable-job-runtime/testing';
import { InMemoryRevisionStore } from '../../../../project-revisions/testing';
import { InMemoryProjectTurnsRepository } from '../repositories/__fixtures__/in-memory-project-turns-repository';

import type { CodegenJobPayload, PreviewJobPayload, ProjectStreamEvent } from '@repo/shared-types';

const ownerId = 'user-owner';
const projectId = 'project-1';
const now = new Date('2026-11-28T10:00:00.000Z');

class RecordingEventPublisher {
  readonly events: ProjectStreamEvent[] = [];

  async publishProjectEventSafely(event: ProjectStreamEvent): Promise<void> {
    this.events.push(event);
  }
}

async function caughtErrorOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {
      throw new Error('expected the call to fail');
    },
    (error: unknown) => error
  );
}

/** A project whose stored tech stack is not one the product knows. */
function buildRepositoryWithUnknownTechStack() {
  const clock = new FakeClock(now);
  const repository = new InMemoryProjectTurnsRepository(clock);
  repository.addProject({
    id: projectId,
    userId: ownerId,
    techStack: 'cobol',
    headRevisionId: 'rev_1',
    name: 'Legacy app',
  });
  repository.addThread({ id: 'thread-main', projectId });
  repository.addRevision({
    id: 'rev_0',
    projectId,
    number: 1,
    parentRevisionId: null,
    turnId: null,
    source: 'create',
    fileCount: 1,
    bytes: 10,
    sha256: 'a'.repeat(64),
    buildStatus: 'unknown',
    createdAt: new Date('2026-11-27T00:00:00.000Z'),
  });
  return { clock, repository };
}

describe('assertProjectHasHeadRevision', () => {
  test('a project with an unknown tech stack fails with an internal error', () => {
    expect(() =>
      assertProjectHasHeadRevision({
        id: projectId,
        userId: ownerId,
        techStack: 'cobol',
        headRevisionId: 'rev_1',
        name: 'Legacy app',
      })
    ).toThrow(InternalServerError);
  });

  test('a project with a known tech stack and HEAD passes through with both set', () => {
    expect(
      assertProjectHasHeadRevision({
        id: projectId,
        userId: ownerId,
        techStack: 'nextjs',
        headRevisionId: 'rev_1',
        name: 'Next app',
      })
    ).toMatchObject({ headRevisionId: 'rev_1', techStack: 'nextjs' });
  });
});

describe('turn flows on a project with an unknown tech stack', () => {
  test('an edit request fails with an internal error, stores no turn and enqueues no job', async () => {
    const { clock, repository } = buildRepositoryWithUnknownTechStack();
    const codegenJobQueue = new InMemoryJobQueueProducer<CodegenJobPayload>();
    const eventPublisher = new RecordingEventPublisher();
    const service = new ProjectTurnsService({
      projectTurnsRepository: repository,
      codegenJobQueue,
      eventPublisher,
      assertUserCanStartAnotherGeneration: async () => undefined,
      createId: () => 'job-1',
      clock,
    });

    const error = await caughtErrorOf(
      service.createEditTurnForUser({
        userId: ownerId,
        projectId,
        message: 'Make the header blue',
        threadId: null,
      })
    );

    expect(error).toBeInstanceOf(InternalServerError);
    expect(repository.turnsOfProject(projectId)).toHaveLength(0);
    expect(codegenJobQueue.enqueuedJobs).toHaveLength(0);
    expect(eventPublisher.events).toHaveLength(0);
  });

  test('a revert request fails with an internal error, stores no turn and enqueues no preview', async () => {
    const { clock, repository } = buildRepositoryWithUnknownTechStack();
    const previewJobQueue = new InMemoryJobQueueProducer<PreviewJobPayload>();
    const eventPublisher = new RecordingEventPublisher();
    const service = new ProjectRevertService({
      projectTurnsRepository: repository,
      revisionStore: new InMemoryRevisionStore(),
      previewJobQueue,
      eventPublisher,
      createId: () => 'job-1',
      clock,
    });

    const error = await caughtErrorOf(
      service.revertProjectToRevisionForUser({ userId: ownerId, projectId, revisionId: 'rev_0' })
    );

    expect(error).toBeInstanceOf(InternalServerError);
    expect(repository.turnsOfProject(projectId)).toHaveLength(0);
    expect(previewJobQueue.enqueuedJobs).toHaveLength(0);
    expect(eventPublisher.events).toHaveLength(0);
  });
});
