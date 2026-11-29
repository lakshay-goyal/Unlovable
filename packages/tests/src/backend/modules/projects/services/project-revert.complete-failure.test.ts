import { ProjectRevertService } from 'backend/src/modules/projects/services/project-revert.service.ts';
import { describe, expect, test } from 'bun:test';

import { buildPreviewEnsureJobId } from '@repo/service-integrations';

import { FakeClock, InMemoryJobQueueProducer } from '../../../../durable-job-runtime/testing';
import { InMemoryRevisionStore } from '../../../../project-revisions/testing';
import { InMemoryProjectTurnsRepository } from '../repositories/__fixtures__/in-memory-project-turns-repository';

import type { PreviewJobPayload, ProjectStreamEvent } from '@repo/shared-types';

const ownerId = 'user-owner';
const projectId = 'project-1';
const now = new Date('2026-11-28T10:00:00.000Z');

class RecordingEventPublisher {
  readonly events: ProjectStreamEvent[] = [];

  async publishProjectEventSafely(event: ProjectStreamEvent): Promise<void> {
    this.events.push(event);
  }
}

/** A project with revisions #1 and #2 (HEAD = rev_2) and a default thread. */
async function buildScenario() {
  const clock = new FakeClock(now);
  const repository = new InMemoryProjectTurnsRepository(clock);
  const revisionStore = new InMemoryRevisionStore();
  const contents = ['export default () => "v1";', 'export default () => "v2";'];

  let parentRevisionId: string | null = null;
  for (const [index, content] of contents.entries()) {
    const committed = await revisionStore.commitRevision({
      projectId,
      turnId: `seed-turn-${index + 1}`,
      parentRevisionId,
      source: index === 0 ? 'create' : 'edit',
      techStack: 'reactjs',
      title: 'Todo app',
      files: [{ path: 'src/App.tsx', content }],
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
  repository.addThread({ id: 'thread-main', projectId });

  const previewJobQueue = new InMemoryJobQueueProducer<PreviewJobPayload>();
  const eventPublisher = new RecordingEventPublisher();
  const service = new ProjectRevertService({
    projectTurnsRepository: repository,
    revisionStore,
    previewJobQueue,
    eventPublisher,
    createId: () => 'job-1',
    clock,
  });
  return { service, repository, revisionStore, previewJobQueue, eventPublisher };
}

describe('ProjectRevertService when completing the turn fails after the commit', () => {
  // Review 11 F1: HEAD already moved, so the revert must still answer, publish and preview.
  test('a database error while completing the turn still answers with the new revision, publishes both events and enqueues the preview', async () => {
    const { service, repository, revisionStore, previewJobQueue, eventPublisher } =
      await buildScenario();
    repository.markTurnAsCompleted = async () => {
      throw new Error('connection terminated unexpectedly');
    };

    const result = await service.revertProjectToRevisionForUser({
      userId: ownerId,
      projectId,
      revisionId: 'rev_1',
    });

    expect(revisionStore.headRevisionIdByProject.get(projectId)).toBe('rev_3');
    expect(result.revision).toMatchObject({ id: 'rev_3', number: 3, source: 'revert' });
    expect(result.turn).toMatchObject({ kind: 'revert', projectId, threadId: 'thread-main' });
    expect(eventPublisher.events.map((event) => event.type)).toEqual([
      'revision_committed',
      'turn_completed',
    ]);
    expect(previewJobQueue.enqueuedJobs).toEqual([
      expect.objectContaining({
        jobId: buildPreviewEnsureJobId(projectId, 'rev_3'),
        payload: expect.objectContaining({ kind: 'preview.ensure', revisionId: 'rev_3' }),
      }),
    ]);
  });
});
