import {
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
} from 'backend/src/errors/api-error.ts';
import {
  ProjectPreviewService,
  decideHeartbeatFollowUp,
  toPreviewSessionSummary,
} from 'backend/src/modules/projects/services/project-preview.service.ts';
import { describe, expect, test } from 'bun:test';

import {
  PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
  buildPreviewEnsureJobId,
} from '@repo/service-integrations';

import { FakeClock, InMemoryJobQueueProducer } from '../../../../durable-job-runtime/testing';

import type { PreviewJobPayload, PreviewSessionStatus } from '@repo/shared-types';
import type {
  PreviewSessionRow,
  ProjectPreviewRepository,
} from '@repo/shared-types/backend/modules/projects/repositories/project-preview.repository';
import type {
  EnqueueJobInput,
  EnqueueJobResult,
  JobQueueProducer,
} from '@repo/shared-types/durable-job-runtime/job-queue-types';

const ownerId = 'user-owner';
const strangerId = 'user-stranger';
const projectId = 'project-1';
const headRevisionId = 'revision-head';
const oldRevisionId = 'revision-old';
const heartbeatIntervalMs = 30_000;
const now = new Date('2026-11-28T10:00:00.000Z');

const activeStatuses: PreviewSessionStatus[] = ['creating', 'ready', 'paused'];

function sessionRow(overrides: Partial<PreviewSessionRow> = {}): PreviewSessionRow {
  return {
    id: 'session-1',
    projectId,
    revisionId: headRevisionId,
    status: 'ready',
    previewUrl: 'https://5173-sandbox.e2b.app',
    lastHeartbeatAt: null,
    readyAt: new Date('2026-11-28T09:00:00.000Z'),
    pausedAt: null,
    errorMessage: null,
    ...overrides,
  };
}

/** Stores preview_session rows in memory; only creating/ready/paused rows are "active". */
class InMemoryProjectPreviewRepository implements ProjectPreviewRepository {
  constructor(public rows: PreviewSessionRow[] = []) {}

  async findActivePreviewSession(projectIdToFind: string): Promise<PreviewSessionRow | null> {
    return (
      this.rows.find(
        (row) => row.projectId === projectIdToFind && activeStatuses.includes(row.status)
      ) ?? null
    );
  }

  async recordPreviewHeartbeat(input: {
    projectId: string;
    now: Date;
  }): Promise<PreviewSessionRow | null> {
    const active = await this.findActivePreviewSession(input.projectId);
    if (!active) return null;
    active.lastHeartbeatAt = input.now;
    return { ...active };
  }
}

/** A queue whose Redis is down. */
class UnavailableJobQueue implements JobQueueProducer<PreviewJobPayload> {
  async enqueueJob(_input: EnqueueJobInput<PreviewJobPayload>): Promise<EnqueueJobResult> {
    throw new Error('connect ECONNREFUSED 127.0.0.1:6379');
  }
}

type Setup = {
  rows?: PreviewSessionRow[];
  head?: string | null;
  queue?: JobQueueProducer<PreviewJobPayload>;
};

function createService(setup: Setup = {}) {
  const repository = new InMemoryProjectPreviewRepository(setup.rows ?? []);
  const inMemoryQueue = new InMemoryJobQueueProducer<PreviewJobPayload>();
  const clock = new FakeClock(now);
  const head = setup.head === undefined ? headRevisionId : setup.head;
  const service = new ProjectPreviewService({
    repository,
    previewJobQueue: setup.queue ?? inMemoryQueue,
    findOwnedProject: async (input) => {
      if (input.projectId !== projectId || input.userId !== ownerId) {
        throw new NotFoundError('Project not found.');
      }
      return { id: projectId, userId: ownerId, headRevisionId: head };
    },
    clock,
    configuration: { heartbeatIntervalMs },
  });
  return { service, repository, queue: inMemoryQueue, clock };
}

function expectedEnsureJob(reason: 'user_opened_project' | 'heartbeat_resume') {
  return {
    jobId: buildPreviewEnsureJobId(projectId, headRevisionId),
    deduplicateForSeconds: PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
    payload: {
      kind: 'preview.ensure' as const,
      projectId,
      userId: ownerId,
      revisionId: headRevisionId,
      triggeredByTurnId: null,
      reason,
    },
  };
}

describe('decideHeartbeatFollowUp', () => {
  // TP01 (R8) — one case per row of the follow-up table
  test('TP01 no HEAD revision means no follow-up, whatever the session', () => {
    for (const activeSession of [null, sessionRow({ status: 'paused' }), sessionRow()]) {
      expect(decideHeartbeatFollowUp({ activeSession, headRevisionId: null })).toEqual({
        action: 'none',
        shouldEnqueueEnsure: false,
      });
    }
  });

  test('TP01 HEAD set and no active session queues an ensure', () => {
    expect(decideHeartbeatFollowUp({ activeSession: null, headRevisionId })).toEqual({
      action: 'ensure_queued',
      shouldEnqueueEnsure: true,
    });
  });

  test('TP01 HEAD set and a paused session queues a resume', () => {
    expect(
      decideHeartbeatFollowUp({ activeSession: sessionRow({ status: 'paused' }), headRevisionId })
    ).toEqual({ action: 'resume_queued', shouldEnqueueEnsure: true });
  });

  test('TP01 HEAD set and a session ready at an older revision queues an ensure', () => {
    expect(
      decideHeartbeatFollowUp({
        activeSession: sessionRow({ revisionId: oldRevisionId }),
        headRevisionId,
      })
    ).toEqual({ action: 'ensure_queued', shouldEnqueueEnsure: true });
  });

  test('TP01 a session ready at HEAD, or still creating, needs no follow-up', () => {
    for (const activeSession of [
      sessionRow(),
      sessionRow({ status: 'creating', revisionId: oldRevisionId }),
    ]) {
      expect(decideHeartbeatFollowUp({ activeSession, headRevisionId })).toEqual({
        action: 'none',
        shouldEnqueueEnsure: false,
      });
    }
  });
});

describe('toPreviewSessionSummary', () => {
  // TP02 (R2)
  test('TP02 dates become ISO strings and missing values stay null', () => {
    const row = sessionRow({
      status: 'paused',
      lastHeartbeatAt: new Date('2026-11-28T09:30:00.000Z'),
      pausedAt: new Date('2026-11-28T09:45:00.000Z'),
      previewUrl: null,
      revisionId: null,
    });

    expect(toPreviewSessionSummary(row)).toEqual({
      id: 'session-1',
      projectId,
      revisionId: null,
      status: 'paused',
      previewUrl: null,
      lastHeartbeatAt: '2026-11-28T09:30:00.000Z',
      readyAt: '2026-11-28T09:00:00.000Z',
      pausedAt: '2026-11-28T09:45:00.000Z',
      errorMessage: null,
    });
  });
});

describe('ProjectPreviewService', () => {
  // TP03 (R1, E1)
  test("TP03 every method rejects another user's project as not found and queues nothing", async () => {
    const { service, queue } = createService({ rows: [sessionRow({ status: 'paused' })] });
    const strangerInput = { userId: strangerId, projectId };

    for (const call of [
      () => service.getProjectPreview(strangerInput),
      () => service.ensureProjectPreview(strangerInput),
      () => service.recordProjectPreviewHeartbeat(strangerInput),
      () => service.stopProjectPreview(strangerInput),
    ]) {
      const error = await call().catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(NotFoundError);
      expect((error as Error).message).toBe('Project not found.');
    }
    expect(queue.enqueuedJobs).toEqual([]);
  });

  test("TP03 a heartbeat for another user's project does not touch the session", async () => {
    const { service, repository } = createService({ rows: [sessionRow()] });

    await service
      .recordProjectPreviewHeartbeat({ userId: strangerId, projectId })
      .catch(() => undefined);

    expect(repository.rows[0]?.lastHeartbeatAt).toBeNull();
  });

  // TP04 (R2)
  test('TP04 get returns the active session as a summary', async () => {
    const { service } = createService({
      rows: [sessionRow({ id: 'old', status: 'stopped' }), sessionRow({ id: 'live' })],
    });

    const result = await service.getProjectPreview({ userId: ownerId, projectId });

    expect(result).toEqual({ preview: toPreviewSessionSummary(sessionRow({ id: 'live' })) });
  });

  test('TP04 get returns null when only stopped or failed sessions exist', async () => {
    const { service } = createService({
      rows: [sessionRow({ id: 'a', status: 'stopped' }), sessionRow({ id: 'b', status: 'failed' })],
    });

    expect(await service.getProjectPreview({ userId: ownerId, projectId })).toEqual({
      preview: null,
    });
  });

  // TP05 (R3, E3)
  test('TP05 ensure on a project without code yet is a conflict and queues nothing', async () => {
    const { service, queue } = createService({ head: null });

    const error = await service
      .ensureProjectPreview({ userId: ownerId, projectId })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ConflictError);
    expect((error as Error).message).toBe(
      'The project has no code yet. Wait for the first generation to finish.'
    );
    expect(queue.enqueuedJobs).toEqual([]);
  });

  // TP06 (R4, E5)
  test('TP06 ensure when the preview is already ready at HEAD answers 200 without queuing', async () => {
    const { service, queue } = createService({ rows: [sessionRow()] });

    const result = await service.ensureProjectPreview({ userId: ownerId, projectId });

    expect(result).toEqual({
      httpStatus: 200,
      data: { preview: toPreviewSessionSummary(sessionRow()), queued: false },
    });
    expect(queue.enqueuedJobs).toEqual([]);
  });

  // TP07 (R5, E4)
  test('TP07 ensure without a ready session queues one job for HEAD and answers 202', async () => {
    const { service, queue } = createService();

    const result = await service.ensureProjectPreview({ userId: ownerId, projectId });

    expect(result).toEqual({ httpStatus: 202, data: { preview: null, queued: true } });
    expect(queue.enqueuedJobs).toEqual([expectedEnsureJob('user_opened_project')]);
  });

  test('TP07 three tabs opening at once queue one job and all answer 202 queued', async () => {
    const { service, queue } = createService();

    const results = await Promise.all([
      service.ensureProjectPreview({ userId: ownerId, projectId }),
      service.ensureProjectPreview({ userId: ownerId, projectId }),
      service.ensureProjectPreview({ userId: ownerId, projectId }),
    ]);

    for (const result of results) {
      expect(result).toEqual({ httpStatus: 202, data: { preview: null, queued: true } });
    }
    expect(queue.enqueuedJobs).toHaveLength(1);
  });

  // TP17 (R4, R5) — edge-case-finder
  test('TP17 ensure for a session ready at an older revision queues HEAD and returns the session', async () => {
    const staleSession = sessionRow({ revisionId: oldRevisionId });
    const { service, queue } = createService({ rows: [staleSession] });

    const result = await service.ensureProjectPreview({ userId: ownerId, projectId });

    expect(result).toEqual({
      httpStatus: 202,
      data: { preview: toPreviewSessionSummary(staleSession), queued: true },
    });
    expect(queue.enqueuedJobs).toEqual([expectedEnsureJob('user_opened_project')]);
  });

  test('TP17 ensure for a creating or paused session still queues (Q2 default)', async () => {
    for (const status of ['creating', 'paused'] as const) {
      const { service, queue } = createService({ rows: [sessionRow({ status })] });

      const result = await service.ensureProjectPreview({ userId: ownerId, projectId });

      expect(result.httpStatus).toBe(202);
      expect(result.data.queued).toBe(true);
      expect(queue.enqueuedJobs).toEqual([expectedEnsureJob('user_opened_project')]);
    }
  });

  // TP08 (R6, E9)
  test('TP08 ensure answers 503 when the preview queue is down', async () => {
    const { service } = createService({ queue: new UnavailableJobQueue() });

    const error = await service
      .ensureProjectPreview({ userId: ownerId, projectId })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ServiceUnavailableError);
    expect((error as Error).message).toBe('Preview queue is unavailable. Please try again.');
  });

  test('TP08 stop answers 503 when the preview queue is down', async () => {
    const { service } = createService({ queue: new UnavailableJobQueue() });

    const error = await service
      .stopProjectPreview({ userId: ownerId, projectId })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ServiceUnavailableError);
    expect((error as Error).message).toBe('Preview queue is unavailable. Please try again.');
  });

  // TP09 (R7, R10)
  test('TP09 a heartbeat stores the clock time and returns it with the configured interval', async () => {
    const { service, repository } = createService({ rows: [sessionRow()] });

    const result = await service.recordProjectPreviewHeartbeat({ userId: ownerId, projectId });

    expect(repository.rows[0]?.lastHeartbeatAt?.toISOString()).toBe(now.toISOString());
    expect(result).toEqual({
      preview: toPreviewSessionSummary(sessionRow({ lastHeartbeatAt: now })),
      action: 'none',
      nextHeartbeatInMs: heartbeatIntervalMs,
    });
  });

  test('TP09 a heartbeat leaves stopped sessions untouched', async () => {
    const { service, repository } = createService({
      rows: [sessionRow({ status: 'stopped' })],
      head: null,
    });

    const result = await service.recordProjectPreviewHeartbeat({ userId: ownerId, projectId });

    expect(repository.rows[0]?.lastHeartbeatAt).toBeNull();
    expect(result).toEqual({
      preview: null,
      action: 'none',
      nextHeartbeatInMs: heartbeatIntervalMs,
    });
  });

  // TP10 (R8, E6)
  test('TP10 a heartbeat for a paused preview queues one resume', async () => {
    const { service, queue } = createService({ rows: [sessionRow({ status: 'paused' })] });

    const result = await service.recordProjectPreviewHeartbeat({ userId: ownerId, projectId });

    expect(result.action).toBe('resume_queued');
    expect(result.preview?.status).toBe('paused');
    expect(queue.enqueuedJobs).toEqual([expectedEnsureJob('heartbeat_resume')]);
  });

  test('TP10 two heartbeats for a paused preview queue one job', async () => {
    const { service, queue, clock } = createService({ rows: [sessionRow({ status: 'paused' })] });

    await service.recordProjectPreviewHeartbeat({ userId: ownerId, projectId });
    clock.advanceByMilliseconds(heartbeatIntervalMs);
    await service.recordProjectPreviewHeartbeat({ userId: ownerId, projectId });

    expect(queue.enqueuedJobs).toHaveLength(1);
  });

  test('TP10 a heartbeat resume and a page-open ensure for the same HEAD share one job', async () => {
    const { service, queue } = createService({ rows: [sessionRow({ status: 'paused' })] });

    await service.recordProjectPreviewHeartbeat({ userId: ownerId, projectId });
    const ensure = await service.ensureProjectPreview({ userId: ownerId, projectId });

    expect(ensure.httpStatus).toBe(202);
    expect(queue.enqueuedJobs).toHaveLength(1);
  });

  // TP11 (R8, E7, E10)
  test('TP11 a heartbeat for a preview behind HEAD queues an ensure for HEAD', async () => {
    const { service, queue } = createService({ rows: [sessionRow({ revisionId: oldRevisionId })] });

    const result = await service.recordProjectPreviewHeartbeat({ userId: ownerId, projectId });

    expect(result.action).toBe('ensure_queued');
    expect(queue.enqueuedJobs).toEqual([expectedEnsureJob('heartbeat_resume')]);
  });

  test('TP11 a heartbeat with no session at all queues an ensure and returns no preview', async () => {
    const { service, queue } = createService();

    const result = await service.recordProjectPreviewHeartbeat({ userId: ownerId, projectId });

    expect(result).toEqual({
      preview: null,
      action: 'ensure_queued',
      nextHeartbeatInMs: heartbeatIntervalMs,
    });
    expect(queue.enqueuedJobs).toEqual([expectedEnsureJob('heartbeat_resume')]);
  });

  // TP12 (R8, E8)
  test('TP12 a heartbeat while the sandbox is being built records presence and queues nothing', async () => {
    const { service, queue, repository } = createService({
      rows: [sessionRow({ status: 'creating', revisionId: oldRevisionId })],
    });

    const result = await service.recordProjectPreviewHeartbeat({ userId: ownerId, projectId });

    expect(result.action).toBe('none');
    expect(result.preview?.lastHeartbeatAt).toBe(now.toISOString());
    expect(repository.rows[0]?.lastHeartbeatAt?.toISOString()).toBe(now.toISOString());
    expect(queue.enqueuedJobs).toEqual([]);
  });

  test('TP12 a heartbeat on a project without code yet records presence and answers none (E3)', async () => {
    const { service, queue } = createService({ head: null });

    const result = await service.recordProjectPreviewHeartbeat({ userId: ownerId, projectId });

    expect(result).toEqual({
      preview: null,
      action: 'none',
      nextHeartbeatInMs: heartbeatIntervalMs,
    });
    expect(queue.enqueuedJobs).toEqual([]);
  });

  // TP13 (R9, E9)
  test('TP13 a heartbeat whose follow-up enqueue fails still answers with action none', async () => {
    const { service, repository } = createService({
      rows: [sessionRow({ status: 'paused' })],
      queue: new UnavailableJobQueue(),
    });

    const result = await service.recordProjectPreviewHeartbeat({ userId: ownerId, projectId });

    expect(result.action).toBe('none');
    expect(result.nextHeartbeatInMs).toBe(heartbeatIntervalMs);
    expect(repository.rows[0]?.lastHeartbeatAt?.toISOString()).toBe(now.toISOString());
  });

  // TP18 (R9, R7, R10) — edge-case-finder
  test('TP18 a heartbeat whose follow-up enqueue fails still returns the recorded session', async () => {
    const { service } = createService({
      rows: [sessionRow({ status: 'paused' })],
      queue: new UnavailableJobQueue(),
    });

    const result = await service.recordProjectPreviewHeartbeat({ userId: ownerId, projectId });

    expect(result).toEqual({
      preview: toPreviewSessionSummary(sessionRow({ status: 'paused', lastHeartbeatAt: now })),
      action: 'none',
      nextHeartbeatInMs: heartbeatIntervalMs,
    });
  });

  // TP14 (R11)
  test('TP14 stop queues one preview.stop requested by the user and answers queued', async () => {
    const { service, queue } = createService({ rows: [sessionRow()] });

    const result = await service.stopProjectPreview({ userId: ownerId, projectId });

    expect(result).toEqual({ queued: true });
    expect(queue.enqueuedJobs).toHaveLength(1);
    expect(queue.enqueuedJobs[0]?.payload).toEqual({
      kind: 'preview.stop',
      projectId,
      userId: ownerId,
      reason: 'user_requested',
    });
  });

  // TP19 (R11) — edge-case-finder
  test('TP19 the stop job id is built from the injected clock in epoch seconds', async () => {
    const { service, queue, clock } = createService();
    clock.setNow(new Date(1_700_000_000_500));

    await service.stopProjectPreview({ userId: ownerId, projectId });

    expect(queue.enqueuedJobs.map((job) => job.jobId)).toEqual([
      `preview-stop:${projectId}:1700000000`,
    ]);
  });
});
