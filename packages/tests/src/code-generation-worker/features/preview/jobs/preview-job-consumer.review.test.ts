/**
 * Spec 08 review (001-architecture-revamp) F1, F3, F4: the consumer start never takes the
 * service down, and a dead-lettered job only closes a preview no other job is working on,
 * killing its sandbox so at most one sandbox per project survives.
 */
/**
 * Spec 08 review (001-architecture-revamp) F1, F3, F4: the consumer start never takes the
 * service down, and a dead-lettered job only closes a preview no other job is working on,
 * killing its sandbox so at most one sandbox per project survives.
 */
import { describe, expect, test } from 'bun:test';
import {
  createPreviewDeadLetterHandler,
  startPreviewJobConsumer,
  stopPreviewJobConsumer,
} from 'code-generation-worker/src/features/preview/jobs/preview-job-consumer.ts';
import {
  PreviewLockBusyError,
  PreviewLockLostError,
} from 'code-generation-worker/src/features/preview/locking/preview-errors.ts';

import {
  PROJECT_ID,
  TEST_CONFIGURATION,
  createPreviewTestWorld,
  ensurePayload,
  previewLockKey,
  seedProject,
  seedSession,
  type PreviewTestWorld,
} from '../__fixtures__/preview-test-world';

import type { PreviewJobPayload } from '@repo/shared-types';
import type {
  JobConsumerOptions,
  JobEnvelope,
} from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

function envelope(payload: PreviewJobPayload): JobEnvelope<PreviewJobPayload> {
  return {
    jobId: 'preview-job-1',
    attempt: 3,
    enqueuedAt: '2026-11-28T10:00:00.000Z',
    availableAt: '2026-11-28T10:00:00.000Z',
    traceId: 'trace-1',
    payload,
  };
}

function createHandler(world: PreviewTestWorld) {
  return createPreviewDeadLetterHandler({
    sessionRepository: world.sessionRepository,
    publishProjectEventSafely: world.dependencies.publishProjectEventSafely,
    clock: world.clock,
    sandboxGateway: world.sandboxGateway,
    lock: { provider: world.lockProvider, ttlMs: TEST_CONFIGURATION.previewLockTtlMs },
  });
}

function seedLiveSession(world: PreviewTestWorld) {
  seedProject(world);
  world.sandboxGateway.seedSandbox('sandbox-live', 'running');
  return seedSession(world, { status: 'ready', sandboxId: 'sandbox-live', revisionId: 'rev-7' });
}

describe('createPreviewDeadLetterHandler review', () => {
  test('F3 a dead-letter while another job holds the project lock leaves that job’s session alone', async () => {
    const world = createPreviewTestWorld();
    const session = seedLiveSession(world);
    await world.lockProvider.acquireLock({
      lockKey: previewLockKey(),
      ttlMs: TEST_CONFIGURATION.previewLockTtlMs,
    });

    await createHandler(world)({
      envelope: envelope(ensurePayload({ revisionId: 'rev-8' })),
      rawEntry: '{}',
      errorMessage: 'Sandbox gateway timed out',
    });

    expect(world.sessionRepository.sessions.find((row) => row.id === session.id)?.status).toBe(
      'ready'
    );
    expect(world.sandboxGateway.sandboxes.has('sandbox-live')).toBe(true);
    expect(world.projectEvents).toEqual([]);
  });

  test('F3 a job that died only on lock contention does not fail the preview', async () => {
    for (const lockError of [
      new PreviewLockBusyError(PROJECT_ID),
      new PreviewLockLostError(PROJECT_ID),
    ]) {
      const world = createPreviewTestWorld();
      const session = seedLiveSession(world);

      await createHandler(world)({
        envelope: envelope(ensurePayload({ revisionId: 'rev-8' })),
        rawEntry: '{}',
        errorMessage: lockError.message,
      });

      expect(world.sessionRepository.sessions.find((row) => row.id === session.id)?.status).toBe(
        'ready'
      );
      expect(world.projectEvents).toEqual([]);
    }
  });

  test('F4 a dead-lettered job kills the failed session’s sandbox and frees the lock', async () => {
    const world = createPreviewTestWorld();
    const session = seedLiveSession(world);

    await createHandler(world)({
      envelope: envelope(ensurePayload({ revisionId: 'rev-7' })),
      rawEntry: '{}',
      errorMessage: 'Sandbox gateway timed out',
    });

    expect(world.sessionRepository.sessions.find((row) => row.id === session.id)?.status).toBe(
      'failed'
    );
    expect(world.sandboxGateway.sandboxes.has('sandbox-live')).toBe(false);
    const lock = await world.lockProvider.acquireLock({
      lockKey: previewLockKey(),
      ttlMs: TEST_CONFIGURATION.previewLockTtlMs,
    });
    expect(lock).not.toBeNull();
  });

  test('F4 a sandbox kill that throws still fails the session and publishes preview_failed', async () => {
    const world = createPreviewTestWorld();
    const session = seedLiveSession(world);
    world.sandboxGateway.failKillsWith(new Error('E2B is unavailable'));

    await createHandler(world)({
      envelope: envelope(ensurePayload({ revisionId: 'rev-7' })),
      rawEntry: '{}',
      errorMessage: 'Sandbox gateway timed out',
    });

    expect(world.sessionRepository.sessions.find((row) => row.id === session.id)?.status).toBe(
      'failed'
    );
    expect(world.projectEvents.map((event) => event.type)).toEqual(['preview_failed']);
  });
});

type FakeConsumer = { start(): Promise<void>; stop(): Promise<void> };

describe('startPreviewJobConsumer review (F1)', () => {
  test('a consumer that fails to start is logged, the start resolves and stop stays a no-op', async () => {
    const createConsumer = (_options: JobConsumerOptions<PreviewJobPayload>): FakeConsumer => ({
      start: async () => {
        throw new Error('Redis connection refused');
      },
      stop: async () => {
        throw new Error('stop must not run on a consumer that never started');
      },
    });

    await expect(startPreviewJobConsumer({ createConsumer })).resolves.toBeUndefined();
    await expect(stopPreviewJobConsumer()).resolves.toBeUndefined();
  });

  test('a consumer that starts is stopped by stopPreviewJobConsumer', async () => {
    let isRunning = false;
    const createConsumer = (_options: JobConsumerOptions<PreviewJobPayload>): FakeConsumer => ({
      start: async () => {
        isRunning = true;
      },
      stop: async () => {
        isRunning = false;
      },
    });

    await startPreviewJobConsumer({ createConsumer });
    expect(isRunning).toBe(true);
    await stopPreviewJobConsumer();
    expect(isRunning).toBe(false);
  });
});
