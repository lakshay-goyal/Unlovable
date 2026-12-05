// Review 01 regressions (F2, F3) for the stream job consumer.
//
// Deterministic: time is a FakeClock, `sleep` moves that clock without waiting, the lease timer is
// a hand-fired fake, and XREADGROUP on an empty stream parks until the connection closes instead
// of waiting real time. Only `setImmediate` turns are used to let pending promise chains finish.
// Review 01 regressions (F2, F3) for the stream job consumer.
//
// Deterministic: time is a FakeClock, `sleep` moves that clock without waiting, the lease timer is
// a hand-fired fake, and XREADGROUP on an empty stream parks until the connection closes instead
// of waiting real time. Only `setImmediate` turns are used to let pending promise chains finish.
// Review 01 regressions (F2, F3) for the stream job consumer.
//
// Deterministic: time is a FakeClock, `sleep` moves that clock without waiting, the lease timer is
// a hand-fired fake, and XREADGROUP on an empty stream parks until the connection closes instead
// of waiting real time. Only `setImmediate` turns are used to let pending promise chains finish.
// Review 01 regressions (F2, F3) for the stream job consumer.
//
// Deterministic: time is a FakeClock, `sleep` moves that clock without waiting, the lease timer is
// a hand-fired fake, and XREADGROUP on an empty stream parks until the connection closes instead
// of waiting real time. Only `setImmediate` turns are used to let pending promise chains finish.
import { describe, expect, test } from 'bun:test';

import {
  RedisStreamJobConsumer,
  STOP_WAIT_FOR_IN_FLIGHT_JOBS_MS,
} from '@repo/durable-job-runtime/src/queue/redis-stream-job-consumer.ts';

import { FakeRedisCommandClient } from '../__tests__/fake-redis-command-client';
import { FakeClock } from '../testing/fake-clock';

import type {
  JobEnvelope,
  RedisCommandClient,
} from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

const start = new Date('2026-11-28T10:00:00.000Z');
const streamKey = 'stream:jobs:review';
const groupName = 'review-workers';
const leaseExtendIntervalMs = 1_000;
const reclaimIdleAfterMs = 60_000;
// The consumer's reclaim loop sleeps max(5 s, reclaimIdleAfterMs / 2) between rounds.
const reclaimIntervalMs = reclaimIdleAfterMs / 2;

type SamplePayload = { kind: string };

/** Lets promise chains that are already scheduled run to their next real wait. */
async function letPendingWorkFinish(): Promise<void> {
  for (let turn = 0; turn < 20; turn += 1) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

function buildEnvelope(overrides: Partial<JobEnvelope<SamplePayload>> = {}) {
  return {
    jobId: 'job-1',
    attempt: 1,
    enqueuedAt: start.toISOString(),
    availableAt: start.toISOString(),
    traceId: 'trace-1',
    payload: { kind: 'sample' },
    ...overrides,
  };
}

async function addJob(redis: FakeRedisCommandClient, envelope: JobEnvelope<SamplePayload>) {
  return String(await redis.send('XADD', [streamKey, '*', 'envelope', JSON.stringify(envelope)]));
}

/**
 * Wraps one fake connection.
 * - XREADGROUP with nothing new parks until `close()` (a real BLOCK, without real time).
 * - `onEntriesRead` runs right after XREADGROUP returned entries, before the consumer sees them.
 * - `keepWorkingAfterClose` copies Bun's RedisClient before the fix: `send` after `close()`
 *   reconnects and the command still reaches Redis.
 */
class ControlledConnection implements RedisCommandClient {
  private parkedReads: (() => void)[] = [];
  private isClosed = false;

  constructor(
    private readonly connection: FakeRedisCommandClient,
    private readonly hooks: { onEntriesRead?: () => void; keepWorkingAfterClose?: boolean }
  ) {}

  async send(command: string, args: string[]): Promise<unknown> {
    if (this.isClosed && !this.hooks.keepWorkingAfterClose) {
      throw new Error(`connection is closed (tried ${command}).`);
    }
    if (command.toUpperCase() !== 'XREADGROUP') return this.connection.send(command, args);

    if (!this.hasUndeliveredEntries()) {
      if (this.isClosed) throw new Error('connection is closed (tried XREADGROUP).');
      await new Promise<void>((resolve) => this.parkedReads.push(resolve));
      throw new Error('connection closed while XREADGROUP was blocking.');
    }
    const reply = await this.connection.send(command, args);
    this.hooks.onEntriesRead?.();
    return reply;
  }

  close(): void {
    this.isClosed = true;
    for (const release of this.parkedReads.splice(0)) release();
  }

  private hasUndeliveredEntries(): boolean {
    const group = this.connection.data.groups.get(`${streamKey} ${groupName}`);
    const lastDelivered = group?.lastDeliveredSequence ?? 0;
    const entries = this.connection.data.streams.get(streamKey) ?? [];
    return entries.some((entry) => Number(entry.entryId.split('-')[0]) > lastDelivered);
  }
}

/** A setInterval/clearInterval pair the test fires by hand. */
class FakeLeaseTimers {
  private nextHandle = 1;
  readonly active = new Map<number, () => void>();

  setInterval = (callback: () => void, _intervalMs: number): unknown => {
    const handle = this.nextHandle;
    this.nextHandle += 1;
    this.active.set(handle, callback);
    return handle;
  };

  clearInterval = (handle: unknown): void => {
    this.active.delete(handle as number);
  };

  fireAll(): void {
    for (const callback of [...this.active.values()]) callback();
  }
}

function buildConsumer(input: {
  clock: FakeClock;
  redis: FakeRedisCommandClient;
  handleJob: (envelope: JobEnvelope<SamplePayload>) => Promise<void>;
  onEntriesRead?: () => void;
  keepWorkingAfterClose?: boolean;
  /** Runs inside every sleep before it resolves, after the clock moved. */
  duringSleep?: (milliseconds: number) => void;
  leaseTimers?: FakeLeaseTimers;
}) {
  const sleep = async (milliseconds: number): Promise<void> => {
    // The reclaim loop is not under test here: park it so it never moves the clock.
    if (milliseconds === reclaimIntervalMs) return new Promise<void>(() => {});
    input.clock.advanceByMilliseconds(milliseconds);
    input.duringSleep?.(milliseconds);
  };

  return new RedisStreamJobConsumer<SamplePayload>({
    redisUrl: 'redis://unused-in-unit-tests',
    streamKey,
    groupName,
    workerNamePrefix: 'review-worker',
    concurrency: 1,
    maxAttempts: 3,
    retryDelaysMs: [2_000, 10_000, 30_000],
    leaseExtendIntervalMs,
    reclaimIdleAfterMs,
    blockTimeoutMs: 5,
    parsePayload: (raw) => raw as SamplePayload,
    handleJob: input.handleJob,
    onJobDeadLettered: async () => {},
    log: () => {},
    createCommandClient: () =>
      new ControlledConnection(input.redis.newConnection(), {
        onEntriesRead: input.onEntriesRead,
        keepWorkingAfterClose: input.keepWorkingAfterClose,
      }),
    clock: input.clock,
    sleep,
    leaseTimers: input.leaseTimers ?? new FakeLeaseTimers(),
  });
}

describe('RedisStreamJobConsumer stop() (review 01)', () => {
  // F2 (a) · R12: stop() stops reading new entries.
  test('a job read just before stop() is never handled and stays pending for reclaim', async () => {
    const clock = new FakeClock(start);
    const redis = new FakeRedisCommandClient(clock);
    const handledJobIds: string[] = [];
    let stopPromise: Promise<void> | null = null;
    let consumer: RedisStreamJobConsumer<SamplePayload> | null = null;
    consumer = buildConsumer({
      clock,
      redis,
      handleJob: async (envelope) => {
        handledJobIds.push(envelope.jobId);
      },
      // The deploy's stop() lands while the XREADGROUP reply is on its way to the loop.
      onEntriesRead: () => {
        stopPromise ??= consumer!.stop();
      },
    });
    const entryId = await addJob(redis, buildEnvelope());
    await consumer.start();

    await letPendingWorkFinish();
    expect(stopPromise).not.toBeNull();
    await stopPromise;
    await letPendingWorkFinish();

    expect(handledJobIds).toEqual([]);
    expect(redis.pendingEntries(streamKey, groupName).map((pending) => pending.entryId)).toEqual([
      entryId,
    ]);
    expect(redis.streamEntries(streamKey).map((entry) => entry.entryId)).toEqual([entryId]);
  });

  // F2 (b) · E19: stop during the retry wait → the handler never runs, the entry stays pending.
  test('stop() during the last step of a retry wait leaves the job unhandled and pending', async () => {
    const clock = new FakeClock(start);
    const redis = new FakeRedisCommandClient(clock);
    const handledJobIds: string[] = [];
    let stopPromise: Promise<void> | null = null;
    let consumer: RedisStreamJobConsumer<SamplePayload> | null = null;
    consumer = buildConsumer({
      clock,
      redis,
      handleJob: async (envelope) => {
        handledJobIds.push(envelope.jobId);
      },
      // The retry waits exactly one lease step; stop() arrives while that step sleeps.
      duringSleep: (milliseconds) => {
        if (milliseconds === leaseExtendIntervalMs) stopPromise ??= consumer!.stop();
      },
    });
    const availableAt = new Date(start.getTime() + leaseExtendIntervalMs).toISOString();
    const entryId = await addJob(redis, buildEnvelope({ attempt: 2, availableAt }));
    await consumer.start();

    await letPendingWorkFinish();
    expect(stopPromise).not.toBeNull();
    await stopPromise;
    await letPendingWorkFinish();

    expect(handledJobIds).toEqual([]);
    expect(redis.pendingEntries(streamKey, groupName).map((pending) => pending.entryId)).toEqual([
      entryId,
    ]);
  });

  // F3 · R12, E10: a job still running when stop() gives up is left for another worker.
  test('a job abandoned by stop() stops renewing its lease, so another worker can reclaim it', async () => {
    const clock = new FakeClock(start);
    const redis = new FakeRedisCommandClient(clock);
    const leaseTimers = new FakeLeaseTimers();
    let handlerStarted = false;
    const consumer = buildConsumer({
      clock,
      redis,
      leaseTimers,
      keepWorkingAfterClose: true,
      handleJob: async () => {
        handlerStarted = true;
        await new Promise<void>(() => {}); // never finishes
      },
    });
    const entryId = await addJob(redis, buildEnvelope());
    await consumer.start();
    await letPendingWorkFinish();
    expect(handlerStarted).toBe(true);
    expect(leaseTimers.active.size).toBe(1); // the running job renews its lease

    await consumer.stop();
    expect(clock.now().getTime() - start.getTime()).toBeGreaterThanOrEqual(
      STOP_WAIT_FOR_IN_FLIGHT_JOBS_MS
    );

    // Time passes after stop(); a lease timer still alive would renew the entry on every tick.
    clock.advanceByMilliseconds(reclaimIdleAfterMs);
    leaseTimers.fireAll();
    await letPendingWorkFinish();

    const otherWorker = redis.newConnection();
    const reclaimReply = (await otherWorker.send('XAUTOCLAIM', [
      streamKey,
      groupName,
      'other-worker',
      String(reclaimIdleAfterMs),
      '0-0',
      'COUNT',
      '10',
    ])) as [string, [string, string[]][], string[]];
    expect(reclaimReply[1].map(([id]) => id)).toEqual([entryId]);
    expect(leaseTimers.active.size).toBe(0);
  });
});

describe('RedisStreamJobConsumer lease ownership after a failed attempt', () => {
  test('a failed attempt whose ownership check cannot reach Redis schedules no retry and stays pending for reclaim', async () => {
    const clock = new FakeClock(start);
    const redis = new FakeRedisCommandClient(clock);
    let handlerRuns = 0;
    const consumer = buildConsumer({
      clock,
      redis,
      handleJob: async () => {
        handlerRuns += 1;
        // The lease check after this failure cannot reach Redis, so ownership is unknown.
        redis.failNextCommand('XCLAIM', new Error('connection reset'));
        throw new Error('model provider failed');
      },
    });
    const entryId = await addJob(redis, buildEnvelope());
    await consumer.start();
    await letPendingWorkFinish();
    await consumer.stop();
    await letPendingWorkFinish();

    expect(handlerRuns).toBe(1);
    // No retry entry was added: a reclaimer that took the entry over would schedule its own.
    expect(redis.streamEntries(streamKey).map((entry) => entry.entryId)).toEqual([entryId]);
    expect(redis.pendingEntries(streamKey, groupName).map((pending) => pending.entryId)).toEqual([
      entryId,
    ]);
  });
});
