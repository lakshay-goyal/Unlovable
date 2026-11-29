import { describe, expect, test } from 'bun:test';
import {
  PRESENCE_PAUSED_MESSAGE,
  PRESENCE_STOPPED_MESSAGE,
} from 'code-generation-worker/src/features/preview-presence/presence-constants.ts';
import { PreviewKeepAliveSweeper } from 'code-generation-worker/src/features/preview-presence/preview-keepalive-sweeper.ts';

import { FakeClock } from '../../../durable-job-runtime/testing';
import { InMemorySandboxGateway } from '../../testing/in-memory-sandbox-gateway';

import {
  buildStoredSession,
  InMemoryPresenceSessionRepository,
  type StoredPresenceSession,
} from './__fixtures__/in-memory-presence-session-repository';

import type { ProjectStreamEvent } from '@repo/shared-types';
import type { PresenceSessionRepository } from '@repo/shared-types/code-generation-worker/features/preview-presence/presence-session-repository';

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const IDLE_TIMEOUT_MS = 5 * MINUTE;
const STARTING_TIMEOUT_MS = 1_000;

const configuration = {
  previewPresenceWindowMs: 90 * SECOND,
  previewSandboxIdleTimeoutMs: IDLE_TIMEOUT_MS,
  previewPausedKillAfterMs: 24 * HOUR,
};

function buildSweepHarness(
  options: {
    gateway?: InMemorySandboxGateway;
    repository?: PresenceSessionRepository;
  } = {}
) {
  const clock = new FakeClock(new Date('2026-11-28T12:00:00.000Z'));
  const repository = new InMemoryPresenceSessionRepository();
  const gateway = options.gateway ?? new InMemorySandboxGateway();
  const publishedEvents: ProjectStreamEvent[] = [];
  const sweeper = new PreviewKeepAliveSweeper({
    presenceRepository: options.repository ?? repository,
    sandboxGateway: gateway,
    publishProjectEventSafely: async (event) => {
      publishedEvents.push(event);
    },
    clock,
    configuration,
  });

  function ago(milliseconds: number): Date {
    return new Date(clock.now().getTime() - milliseconds);
  }

  /** Creates a sandbox in the gateway and a session pointing at it. */
  async function addSessionWithSandbox(
    overrides: Partial<StoredPresenceSession> & { id: string },
    sandboxState: 'running' | 'paused' = 'running'
  ): Promise<StoredPresenceSession> {
    const { sandboxId } = await gateway.createSandbox({
      templateAlias: 'unlovable-vite',
      metadata: { projectId: overrides.projectId ?? 'project-1' },
      timeoutMs: STARTING_TIMEOUT_MS,
    });
    if (sandboxState === 'paused') await gateway.pauseSandbox(sandboxId);
    const session = buildStoredSession({ sandboxId, updatedAt: ago(2 * HOUR), ...overrides });
    repository.sessions.push(session);
    return session;
  }

  function sandboxTimeoutMs(sandboxId: string | null): number | undefined {
    return gateway.sandboxes.get(sandboxId ?? '')?.timeoutMs;
  }

  return {
    clock,
    repository,
    gateway,
    publishedEvents,
    sweeper,
    ago,
    addSessionWithSandbox,
    sandboxTimeoutMs,
  };
}

describe('PreviewKeepAliveSweeper', () => {
  // TP05 (R2, R3)
  test('TP05 building and watched previews get the idle timeout again and are counted', async () => {
    const harness = buildSweepHarness();
    const building = await harness.addSessionWithSandbox({ id: 'building', status: 'creating' });
    const watched = await harness.addSessionWithSandbox({
      id: 'watched',
      status: 'ready',
      lastHeartbeatAt: harness.ago(60 * SECOND),
    });

    const result = await harness.sweeper.runOneKeepAliveSweep();

    expect(harness.sandboxTimeoutMs(building.sandboxId)).toBe(IDLE_TIMEOUT_MS);
    expect(harness.sandboxTimeoutMs(watched.sandboxId)).toBe(IDLE_TIMEOUT_MS);
    expect(result).toEqual({ sessionsChecked: 2, extended: 2, paused: 0, stopped: 0, failed: 0 });
    expect(harness.publishedEvents).toEqual([]);
  });

  // TP06 (R3, E5)
  test('TP06 a watched preview whose sandbox was killed outside the app is marked stopped', async () => {
    const harness = buildSweepHarness();
    const watched = await harness.addSessionWithSandbox({
      id: 'watched',
      projectId: 'project-7',
      revisionId: 'revision-7',
      lastHeartbeatAt: harness.ago(30 * SECOND),
    });
    harness.gateway.markSandboxMissing(watched.sandboxId!);

    const result = await harness.sweeper.runOneKeepAliveSweep();

    const stored = harness.repository.sessionById('watched')!;
    expect(stored.status).toBe('stopped');
    expect(stored.endedAt).toEqual(harness.clock.now());
    expect(harness.publishedEvents).toEqual([
      expect.objectContaining({
        type: 'preview_status',
        projectId: 'project-7',
        revisionId: 'revision-7',
        status: 'stopped',
        message: PRESENCE_STOPPED_MESSAGE,
      }),
    ]);
    expect(result).toMatchObject({ sessionsChecked: 1, extended: 0, stopped: 1, failed: 0 });
  });

  // TP07 (R4, E2)
  test('TP07 an abandoned preview that E2B already paused is recorded as paused, announced once', async () => {
    const harness = buildSweepHarness();
    await harness.addSessionWithSandbox(
      {
        id: 'abandoned',
        projectId: 'project-2',
        revisionId: 'revision-2',
        lastHeartbeatAt: harness.ago(7 * MINUTE),
      },
      'paused'
    );

    const first = await harness.sweeper.runOneKeepAliveSweep();
    harness.clock.advanceByMilliseconds(30 * SECOND);
    const second = await harness.sweeper.runOneKeepAliveSweep();

    const stored = harness.repository.sessionById('abandoned')!;
    expect(stored.status).toBe('paused');
    expect(stored.pausedAt).toEqual(harness.ago(30 * SECOND));
    expect(harness.publishedEvents).toEqual([
      expect.objectContaining({
        type: 'preview_status',
        projectId: 'project-2',
        revisionId: 'revision-2',
        status: 'paused',
        message: PRESENCE_PAUSED_MESSAGE,
      }),
    ]);
    expect(first).toMatchObject({ paused: 1, extended: 0 });
    expect(second).toMatchObject({ paused: 0, extended: 0 });
  });

  // TP08 (R4)
  test('TP08 an abandoned preview whose sandbox still runs is paused through the gateway', async () => {
    const harness = buildSweepHarness();
    const abandoned = await harness.addSessionWithSandbox({
      id: 'abandoned',
      lastHeartbeatAt: harness.ago(10 * MINUTE),
    });

    const result = await harness.sweeper.runOneKeepAliveSweep();

    expect(await harness.gateway.getSandboxState(abandoned.sandboxId!)).toBe('paused');
    expect(harness.repository.sessionById('abandoned')!.status).toBe('paused');
    expect(harness.publishedEvents).toEqual([
      expect.objectContaining({ type: 'preview_status', status: 'paused' }),
    ]);
    expect(result).toMatchObject({ sessionsChecked: 1, paused: 1, stopped: 0 });
  });

  test('TP08 an abandoned running sandbox that vanishes while being paused is marked stopped', async () => {
    const pausingFindsNothing = new (class extends InMemorySandboxGateway {
      override async pauseSandbox(sandboxId: string): Promise<'paused' | 'missing'> {
        this.markSandboxMissing(sandboxId);
        return 'missing';
      }
    })();
    const harness = buildSweepHarness({ gateway: pausingFindsNothing });
    await harness.addSessionWithSandbox({
      id: 'abandoned',
      lastHeartbeatAt: harness.ago(10 * MINUTE),
    });

    const result = await harness.sweeper.runOneKeepAliveSweep();

    expect(harness.repository.sessionById('abandoned')!.status).toBe('stopped');
    expect(harness.publishedEvents).toEqual([
      expect.objectContaining({ type: 'preview_status', status: 'stopped' }),
    ]);
    expect(result).toMatchObject({ paused: 0, stopped: 1 });
  });

  // TP09 (R6)
  test('TP09 a recently left preview and a recently paused one are not touched in E2B', async () => {
    const harness = buildSweepHarness();
    const recentlyLeft = await harness.addSessionWithSandbox({
      id: 'recently-left',
      lastHeartbeatAt: harness.ago(3 * MINUTE),
    });
    const recentlyPaused = await harness.addSessionWithSandbox(
      { id: 'recently-paused', status: 'paused', pausedAt: harness.ago(1 * HOUR) },
      'paused'
    );

    const result = await harness.sweeper.runOneKeepAliveSweep();

    expect(harness.sandboxTimeoutMs(recentlyLeft.sandboxId)).toBe(STARTING_TIMEOUT_MS);
    expect(await harness.gateway.getSandboxState(recentlyLeft.sandboxId!)).toBe('running');
    expect(harness.sandboxTimeoutMs(recentlyPaused.sandboxId)).toBe(STARTING_TIMEOUT_MS);
    expect(await harness.gateway.getSandboxState(recentlyPaused.sandboxId!)).toBe('paused');
    expect(harness.repository.sessionById('recently-left')!.status).toBe('ready');
    expect(harness.repository.sessionById('recently-paused')!.status).toBe('paused');
    expect(harness.publishedEvents).toEqual([]);
    expect(result).toEqual({ sessionsChecked: 2, extended: 0, paused: 0, stopped: 0, failed: 0 });
  });

  // TP10 (R5, E6, E7)
  test('TP10 a preview paused for 25 h is killed and stopped, also when E2B already lost it', async () => {
    const harness = buildSweepHarness();
    const longPaused = await harness.addSessionWithSandbox(
      {
        id: 'long-paused',
        projectId: 'project-3',
        status: 'paused',
        pausedAt: harness.ago(25 * HOUR),
      },
      'paused'
    );
    const alreadyGone = await harness.addSessionWithSandbox(
      {
        id: 'already-gone',
        projectId: 'project-4',
        status: 'paused',
        pausedAt: harness.ago(25 * HOUR),
      },
      'paused'
    );
    harness.gateway.markSandboxMissing(alreadyGone.sandboxId!);

    const result = await harness.sweeper.runOneKeepAliveSweep();

    expect(await harness.gateway.getSandboxState(longPaused.sandboxId!)).toBe('missing');
    for (const sessionId of ['long-paused', 'already-gone']) {
      const stored = harness.repository.sessionById(sessionId)!;
      expect(stored.status).toBe('stopped');
      expect(stored.endedAt).toEqual(harness.clock.now());
    }
    expect(harness.publishedEvents).toHaveLength(2);
    expect(harness.publishedEvents).toEqual([
      expect.objectContaining({
        type: 'preview_status',
        status: 'stopped',
        message: PRESENCE_STOPPED_MESSAGE,
      }),
      expect.objectContaining({ type: 'preview_status', status: 'stopped' }),
    ]);
    expect(result).toMatchObject({ sessionsChecked: 2, stopped: 2, failed: 0 });
  });

  // TP11 (R7, E8)
  test('TP11 an E2B error on one preview does not stop the sweep for the next one', async () => {
    const timesOutForBrokenSandbox = new (class extends InMemorySandboxGateway {
      brokenSandboxId = '';
      override async extendSandboxTimeout(
        sandboxId: string,
        timeoutMs: number
      ): Promise<'extended' | 'missing'> {
        if (sandboxId === this.brokenSandboxId) throw new Error('E2B request timed out');
        return super.extendSandboxTimeout(sandboxId, timeoutMs);
      }
    })();
    const harness = buildSweepHarness({ gateway: timesOutForBrokenSandbox });
    const broken = await harness.addSessionWithSandbox({
      id: 'broken',
      status: 'creating',
      updatedAt: harness.ago(3 * HOUR),
    });
    timesOutForBrokenSandbox.brokenSandboxId = broken.sandboxId!;
    const healthy = await harness.addSessionWithSandbox({
      id: 'healthy',
      status: 'creating',
      updatedAt: harness.ago(1 * HOUR),
    });

    const result = await harness.sweeper.runOneKeepAliveSweep();

    expect(harness.sandboxTimeoutMs(healthy.sandboxId)).toBe(IDLE_TIMEOUT_MS);
    expect(harness.repository.sessionById('broken')!.status).toBe('creating');
    expect(result).toEqual({ sessionsChecked: 2, extended: 1, paused: 0, stopped: 0, failed: 1 });
  });

  // TP12 (R4, E10)
  test('TP12 when two replicas pause the same preview, the paused event goes out once', async () => {
    const harness = buildSweepHarness();
    await harness.addSessionWithSandbox(
      { id: 'abandoned', lastHeartbeatAt: harness.ago(10 * MINUTE) },
      'paused'
    );
    // The second replica listed the sessions before the first replica wrote 'paused'.
    const staleListing = await harness.repository.listSessionsWithSandbox(500);
    const secondReplicaRepository: PresenceSessionRepository = Object.assign(
      Object.create(harness.repository),
      { listSessionsWithSandbox: async () => staleListing.map((row) => ({ ...row })) }
    );
    const secondReplica = buildSweepHarness({
      gateway: harness.gateway,
      repository: secondReplicaRepository,
    });

    const firstResult = await harness.sweeper.runOneKeepAliveSweep();
    const secondResult = await secondReplica.sweeper.runOneKeepAliveSweep();

    expect(harness.repository.sessionById('abandoned')!.status).toBe('paused');
    expect(harness.publishedEvents).toHaveLength(1);
    expect(secondReplica.publishedEvents).toEqual([]);
    expect(firstResult).toMatchObject({ paused: 1 });
    expect(secondResult).toMatchObject({ paused: 0 });
  });
});
