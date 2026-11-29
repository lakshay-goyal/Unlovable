import { ConflictError, NotFoundError } from 'backend/src/errors/api-error.ts';
import { ProjectRevertService } from 'backend/src/modules/projects/services/project-revert.service.ts';
import { describe, expect, test } from 'bun:test';

import { RevisionConflictError, RevisionIntegrityError } from '@repo/project-revisions';
import {
  buildPreviewEnsureJobId,
  PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
} from '@repo/service-integrations';

import { FakeClock, InMemoryJobQueueProducer } from '../../../../durable-job-runtime/testing';
import { InMemoryRevisionStore } from '../../../../project-revisions/testing';
import { InMemoryProjectTurnsRepository } from '../repositories/__fixtures__/in-memory-project-turns-repository';

import type { PreviewJobPayload, ProjectStreamEvent } from '@repo/shared-types';
import type {
  EnqueueJobInput,
  JobQueueProducer,
} from '@repo/shared-types/durable-job-runtime/job-queue-types';
import type { RevisionFile } from '@repo/shared-types/project-revisions/revision-types';

const ownerId = 'user-owner';
const projectId = 'project-1';
const otherProjectId = 'project-2';
const now = new Date('2026-11-28T10:00:00.000Z');

const filesOfRevision: Record<number, RevisionFile[]> = {
  1: [{ path: 'src/App.tsx', content: 'export default () => "v1";' }],
  2: [
    { path: 'src/App.tsx', content: 'export default () => "v2";' },
    { path: 'src/Header.tsx', content: 'export const Header = () => "blue";' },
  ],
  3: [{ path: 'src/App.tsx', content: 'export default () => "v3";' }],
  4: [{ path: 'src/App.tsx', content: 'export default () => "v4";' }],
};

class RecordingEventPublisher {
  readonly events: ProjectStreamEvent[] = [];

  async publishProjectEventSafely(event: ProjectStreamEvent): Promise<void> {
    this.events.push(event);
  }
}

class FailingPreviewQueue implements JobQueueProducer<PreviewJobPayload> {
  async enqueueJob(_input: EnqueueJobInput<PreviewJobPayload>): Promise<never> {
    throw new Error('redis is down');
  }
}

/**
 * Builds a project whose revisions #1..#N are committed in the in-memory store (ids rev_1..rev_N)
 * and mirrored as rows in the in-memory repository; HEAD is the last one.
 */
async function buildScenario(
  options: {
    revisionFiles?: RevisionFile[][];
    previewJobQueue?: JobQueueProducer<PreviewJobPayload>;
    withThread?: boolean;
  } = {}
) {
  const clock = new FakeClock(now);
  const repository = new InMemoryProjectTurnsRepository(clock);
  const revisionStore = new InMemoryRevisionStore();
  const revisionFiles = options.revisionFiles ?? [1, 2, 3, 4].map((n) => filesOfRevision[n]!);

  let parentRevisionId: string | null = null;
  for (const [index, files] of revisionFiles.entries()) {
    const committed = await revisionStore.commitRevision({
      projectId,
      turnId: `seed-turn-${index + 1}`,
      parentRevisionId,
      source: index === 0 ? 'create' : 'edit',
      techStack: 'reactjs',
      title: 'Todo app',
      files,
    });
    repository.addRevision({
      id: committed.revisionId,
      projectId,
      number: committed.revisionNumber,
      parentRevisionId,
      turnId: null,
      source: index === 0 ? 'create' : 'edit',
      fileCount: committed.fileCount,
      bytes: committed.bytes,
      sha256: committed.sha256,
      buildStatus: 'unknown',
      createdAt: new Date('2026-11-27T00:00:00.000Z'),
    });
    parentRevisionId = committed.revisionId;
  }

  repository.addProject({
    id: projectId,
    userId: ownerId,
    techStack: 'reactjs',
    headRevisionId: parentRevisionId,
    name: 'Todo app',
  });
  repository.addProject({
    id: otherProjectId,
    userId: ownerId,
    techStack: 'reactjs',
    headRevisionId: 'rev_other',
    name: 'Other app',
  });
  repository.addRevision({
    id: 'rev_other',
    projectId: otherProjectId,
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
  if (options.withThread ?? true) {
    repository.addThread({ id: 'thread-main', projectId });
  }

  const previewJobQueue = new InMemoryJobQueueProducer<PreviewJobPayload>();
  const eventPublisher = new RecordingEventPublisher();
  let nextId = 1;
  const service = new ProjectRevertService({
    projectTurnsRepository: repository,
    revisionStore,
    previewJobQueue: options.previewJobQueue ?? previewJobQueue,
    eventPublisher,
    createId: () => `job-${nextId++}`,
    clock,
  });
  return { service, repository, revisionStore, previewJobQueue, eventPublisher };
}

async function caughtErrorOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {
      throw new Error('expected the call to fail');
    },
    (error: unknown) => error
  );
}

function byteCountOf(files: RevisionFile[]): number {
  return files.reduce((total, file) => total + Buffer.byteLength(file.content), 0);
}

describe('ProjectRevertService.revertProjectToRevisionForUser', () => {
  // TP08 (R8, E13)
  test('TP08 reverting to #2 while HEAD is #4 commits #5 with #2 files, completes the turn, publishes two events and enqueues a preview', async () => {
    const { service, repository, revisionStore, previewJobQueue, eventPublisher } =
      await buildScenario();

    const result = await service.revertProjectToRevisionForUser({
      userId: ownerId,
      projectId,
      revisionId: 'rev_2',
    });

    expect(revisionStore.headRevisionIdByProject.get(projectId)).toBe('rev_5');
    expect(await revisionStore.loadRevisionFiles({ projectId, revisionId: 'rev_5' })).toEqual(
      filesOfRevision[2]!
    );

    expect(result.revision).toMatchObject({
      id: 'rev_5',
      projectId,
      number: 5,
      parentRevisionId: 'rev_4',
      turnId: result.turn.id,
      source: 'revert',
      fileCount: 2,
      bytes: byteCountOf(filesOfRevision[2]!),
      buildStatus: 'unknown',
      createdAt: now.toISOString(),
    });
    expect(result.revision.sha256).toMatch(/^[0-9a-f]{64}$/);

    expect(result.turn).toMatchObject({
      projectId,
      threadId: 'thread-main',
      kind: 'revert',
      status: 'completed',
      userMessage: 'Revert to revision #2',
      assistantSummary: 'Reverted to revision #2.',
      baseRevisionId: 'rev_4',
      resultRevisionId: 'rev_5',
      failureReason: null,
      startedAt: now.toISOString(),
      completedAt: now.toISOString(),
    });
    const [stored] = repository.turnsOfProject(projectId);
    expect(stored?.status).toBe('completed');
    expect(stored?.jobId).toBe('job-1');

    expect(eventPublisher.events).toEqual([
      {
        type: 'revision_committed',
        projectId,
        turnId: result.turn.id,
        revisionId: 'rev_5',
        revisionNumber: 5,
        source: 'revert',
        fileCount: 2,
        changedPaths: ['src/App.tsx', 'src/Header.tsx'],
        createdAt: now.toISOString(),
      },
      {
        type: 'turn_completed',
        projectId,
        turnId: result.turn.id,
        revisionId: 'rev_5',
        summary: 'Reverted to revision #2.',
        createdAt: now.toISOString(),
      },
    ]);

    expect(previewJobQueue.enqueuedJobs).toEqual([
      {
        jobId: buildPreviewEnsureJobId(projectId, 'rev_5'),
        deduplicateForSeconds: PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
        payload: {
          kind: 'preview.ensure',
          projectId,
          userId: ownerId,
          revisionId: 'rev_5',
          triggeredByTurnId: null,
          reason: 'revision_committed',
        },
      },
    ]);
  });

  // TP09 (R9, E7)
  test('TP09 reverting to HEAD answers the already-current conflict and inserts no turn', async () => {
    const { service, repository, revisionStore } = await buildScenario();

    const error = await caughtErrorOf(
      service.revertProjectToRevisionForUser({ userId: ownerId, projectId, revisionId: 'rev_4' })
    );

    expect(error).toBeInstanceOf(ConflictError);
    expect((error as Error).message).toBe('This revision is already the current version.');
    expect(repository.turnsOfProject(projectId)).toHaveLength(0);
    expect(revisionStore.headRevisionIdByProject.get(projectId)).toBe('rev_4');
  });

  // TP10 (R10, E12)
  test('TP10 a revision id from another project answers Revision not found', async () => {
    const { service, repository } = await buildScenario();

    for (const revisionId of ['rev_other', 'rev_missing']) {
      const error = await caughtErrorOf(
        service.revertProjectToRevisionForUser({ userId: ownerId, projectId, revisionId })
      );
      expect(error).toBeInstanceOf(NotFoundError);
      expect((error as Error).message).toBe('Revision not found.');
    }
    expect(repository.turnsOfProject(projectId)).toHaveLength(0);
  });

  // TP10 (R13, E12)
  test("TP10 another user's project answers Project not found", async () => {
    const { service } = await buildScenario();

    const error = await caughtErrorOf(
      service.revertProjectToRevisionForUser({
        userId: 'user-stranger',
        projectId,
        revisionId: 'rev_2',
      })
    );

    expect(error).toBeInstanceOf(NotFoundError);
    expect((error as Error).message).toBe('Project not found.');
  });

  // TP11 (R11, E9)
  test('TP11 a commit that fails with RevisionConflictError marks the turn failed conflict and answers 409', async () => {
    const { service, repository, revisionStore, eventPublisher, previewJobQueue } =
      await buildScenario();
    revisionStore.failNextCommitWith(new RevisionConflictError('head moved to rev_9'));

    const error = await caughtErrorOf(
      service.revertProjectToRevisionForUser({ userId: ownerId, projectId, revisionId: 'rev_2' })
    );

    expect(error).toBeInstanceOf(ConflictError);
    expect((error as Error).message).toBe(
      'The project changed while reverting. Reload and try again.'
    );
    const [stored] = repository.turnsOfProject(projectId);
    expect(stored?.status).toBe('failed');
    expect(stored?.failureReason).toBe('conflict');
    expect(stored?.errorMessage).toBe('The project changed while reverting.');
    expect(eventPublisher.events.map((event) => event.type)).not.toContain('turn_completed');
    expect(previewJobQueue.enqueuedJobs).toHaveLength(0);
  });

  // TP12 (R11, E10)
  test('TP12 a commit that fails for another reason marks the turn failed internal_error and rethrows', async () => {
    const { service, repository, revisionStore } = await buildScenario();
    const storageError = new Error('s3 is unavailable');
    revisionStore.failNextCommitWith(storageError);

    const error = await caughtErrorOf(
      service.revertProjectToRevisionForUser({ userId: ownerId, projectId, revisionId: 'rev_2' })
    );

    expect(error).toBe(storageError);
    const [stored] = repository.turnsOfProject(projectId);
    expect(stored?.status).toBe('failed');
    expect(stored?.failureReason).toBe('internal_error');
    expect(stored?.errorMessage).toBe('Revert failed.');
  });

  // TP13 (R12, E11)
  test('TP13 a failing preview queue after the commit still returns the result', async () => {
    const { service, revisionStore, eventPublisher } = await buildScenario({
      previewJobQueue: new FailingPreviewQueue(),
    });

    const result = await service.revertProjectToRevisionForUser({
      userId: ownerId,
      projectId,
      revisionId: 'rev_2',
    });

    expect(result.revision.id).toBe('rev_5');
    expect(result.turn.status).toBe('completed');
    expect(revisionStore.headRevisionIdByProject.get(projectId)).toBe('rev_5');
    expect(eventPublisher.events.map((event) => event.type)).toEqual([
      'revision_committed',
      'turn_completed',
    ]);
  });

  // TP14 (R4, R8, E8)
  test('TP14 a revert while an edit turn is queued answers the in-progress conflict', async () => {
    const { service, repository, revisionStore } = await buildScenario();
    repository.addTurn({
      id: 'turn-edit-queued',
      projectId,
      threadId: 'thread-main',
      userId: ownerId,
      kind: 'edit',
      status: 'queued',
      jobId: 'job-edit',
      userMessage: 'Make it blue',
      assistantSummary: null,
      baseRevisionId: 'rev_4',
      resultRevisionId: null,
      parentTurnId: null,
      repairAttempt: 0,
      failureReason: null,
      errorMessage: null,
      createdAt: now,
      startedAt: null,
      completedAt: null,
    });

    const error = await caughtErrorOf(
      service.revertProjectToRevisionForUser({ userId: ownerId, projectId, revisionId: 'rev_2' })
    );

    expect(error).toBeInstanceOf(ConflictError);
    expect((error as Error).message).toBe(
      'The project already has a change in progress. Wait for it to finish.'
    );
    expect(repository.turnsOfProject(projectId)).toHaveLength(1);
    expect(revisionStore.headRevisionIdByProject.get(projectId)).toBe('rev_4');
  });

  // TP17 (R9, R11, E13) — edge case: target files equal HEAD files
  test('TP17 reverting to a revision whose files equal HEAD answers already-current and frees the slot', async () => {
    // HEAD #5 is a copy of #2 (an earlier revert), so committing #2 again changes no file.
    const { service, repository } = await buildScenario({
      revisionFiles: [1, 2, 3, 4, 2].map((n) => filesOfRevision[n]!),
    });

    const error = await caughtErrorOf(
      service.revertProjectToRevisionForUser({ userId: ownerId, projectId, revisionId: 'rev_2' })
    );

    expect(error).toBeInstanceOf(ConflictError);
    expect((error as Error).message).toBe('This revision is already the current version.');
    const [stored] = repository.turnsOfProject(projectId);
    expect(stored?.status).toBe('failed');
    expect(stored?.failureReason).toBe('no_changes');
  });

  // TP18 (R11) — edge case: loading the target files fails after the turn is inserted
  test('TP18 a failing file load marks the turn failed internal_error, rethrows and frees the slot', async () => {
    const { service, repository, revisionStore } = await buildScenario();
    const integrityError = new RevisionIntegrityError('snapshot sha256 mismatch');
    revisionStore.loadRevisionFiles = async () => {
      throw integrityError;
    };

    const error = await caughtErrorOf(
      service.revertProjectToRevisionForUser({ userId: ownerId, projectId, revisionId: 'rev_2' })
    );

    expect(error).toBe(integrityError);
    const [stored] = repository.turnsOfProject(projectId);
    expect(stored?.status).toBe('failed');
    expect(stored?.failureReason).toBe('internal_error');
    expect(stored?.errorMessage).toBe('Revert failed.');
  });

  // TP20 (R8) — edge case: the turn was finished elsewhere after the commit
  test('TP20 when completing the turn finds it no longer running the revert still answers with the revision and enqueues the preview', async () => {
    const { service, repository, previewJobQueue, eventPublisher } = await buildScenario();
    repository.markTurnAsCompleted = async () => null;

    const result = await service.revertProjectToRevisionForUser({
      userId: ownerId,
      projectId,
      revisionId: 'rev_2',
    });

    expect(result.revision.id).toBe('rev_5');
    expect(result.turn.kind).toBe('revert');
    expect(eventPublisher.events.map((event) => event.type)).toContain('revision_committed');
    expect(previewJobQueue.enqueuedJobs.map((job) => job.payload)).toEqual([
      expect.objectContaining({ kind: 'preview.ensure', revisionId: 'rev_5' }),
    ]);
  });

  // TP21 (R3, R8) — edge case: project without a thread
  test('TP21 a project with no thread answers Thread not found and inserts no turn', async () => {
    const { service, repository } = await buildScenario({ withThread: false });

    const error = await caughtErrorOf(
      service.revertProjectToRevisionForUser({ userId: ownerId, projectId, revisionId: 'rev_2' })
    );

    expect(error).toBeInstanceOf(NotFoundError);
    expect((error as Error).message).toBe('Thread not found.');
    expect(repository.turnsOfProject(projectId)).toHaveLength(0);
  });
});
