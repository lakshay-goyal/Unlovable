import { hostname } from 'node:os';

import { afterEach, describe, expect, test } from 'bun:test';

import { PermanentJobFailure } from '@repo/durable-job-runtime/src/job-queue-types.ts';
// The parser helpers do not exist before spec 01 is built. A namespace import keeps the other
// tests in this file runnable (a named import of a missing export fails the whole file).
import * as consumerModule from '@repo/durable-job-runtime/src/redis-stream-job-consumer.ts';
import { RedisStreamJobConsumer } from '@repo/durable-job-runtime/src/redis-stream-job-consumer.ts';

import {
  FakeRedisCommandClient,
  waitRealMilliseconds,
} from './__tests__/fake-redis-command-client';
import { FakeClock } from './testing/fake-clock';

import type {
  JobConsumerOptions,
  JobEnvelope,
  JobHandlerContext,
} from '@repo/shared-types/durable-job-runtime/job-queue-types';

const start = new Date('2026-11-28T10:00:00.000Z');
const streamKey = 'stream:jobs:test';
const deadStreamKey = `${streamKey}:dead`;
const groupName = 'test-workers';

type SamplePayload = { kind: string; shouldFail?: boolean };

type ParserHelpers = {
  readStreamEntriesFromReply(reply: unknown): { entryId: string; fields: Record<string, string> }[];
  readEnvelopeFromStreamEntry(entry: {
    entryId: string;
    fields: Record<string, string>;
  }): JobEnvelope<unknown> | null;
};
const parserHelpers = consumerModule as unknown as Partial<ParserHelpers>;

/** Lets other loops run; time on the fake clock does not move. */
const sleepWithoutMovingTime = async (_milliseconds: number) => {
  await waitRealMilliseconds(1);
};

/** Moves the fake clock forward (at most one second per call) and lets other loops run. */
function sleepThatMovesTime(clock: FakeClock) {
  return async (milliseconds: number) => {
    clock.advanceByMilliseconds(Math.min(milliseconds, 1_000));
    await waitRealMilliseconds(1);
  };
}

function samplePayloadParser(raw: unknown): SamplePayload {
  if (typeof raw !== 'object' || raw === null || typeof (raw as SamplePayload).kind !== 'string') {
    throw new Error('The payload has no kind.');
  }
  return raw as SamplePayload;
}

function buildEnvelope(overrides: Partial<JobEnvelope<unknown>> = {}): JobEnvelope<unknown> {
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

const runningConsumers: RedisStreamJobConsumer<SamplePayload>[] = [];

afterEach(async () => {
  while (runningConsumers.length > 0) {
    const consumer = runningConsumers.pop()!;
    try {
      await consumer.stop();
    } catch {
      // A consumer that never started (stub) cannot stop either.
    }
  }
});

type DeadLetterCall = {
  envelope: JobEnvelope<SamplePayload> | null;
  rawEntry: string;
  errorMessage: string;
};

function buildConsumerHarness(
  options: {
    clock?: FakeClock;
    redis?: FakeRedisCommandClient;
    handleJob?: JobConsumerOptions<SamplePayload>['handleJob'];
    onJobDeadLettered?: JobConsumerOptions<SamplePayload>['onJobDeadLettered'];
    sleep?: (milliseconds: number) => Promise<void>;
  } & Partial<
    Pick<
      JobConsumerOptions<SamplePayload>,
      'leaseExtendIntervalMs' | 'reclaimIdleAfterMs' | 'maxAttempts' | 'concurrency'
    >
  > = {}
) {
  const clock = options.clock ?? new FakeClock(start);
  const redis = options.redis ?? new FakeRedisCommandClient(clock);
  const attemptsSeen: number[] = [];
  const contextsSeen: JobHandlerContext[] = [];
  const handlerStartTimes: Date[] = [];
  const deadLetterCalls: DeadLetterCall[] = [];

  const consumer = new RedisStreamJobConsumer<SamplePayload>({
    redisUrl: 'redis://unused-in-unit-tests',
    streamKey,
    groupName,
    workerNamePrefix: 'test-worker',
    concurrency: options.concurrency ?? 1,
    maxAttempts: options.maxAttempts ?? 3,
    retryDelaysMs: [2_000, 10_000, 30_000],
    leaseExtendIntervalMs: options.leaseExtendIntervalMs ?? 1_000,
    reclaimIdleAfterMs: options.reclaimIdleAfterMs ?? 3_600_000,
    blockTimeoutMs: 5,
    parsePayload: samplePayloadParser,
    handleJob: async (envelope, context) => {
      attemptsSeen.push(envelope.attempt);
      contextsSeen.push(context);
      handlerStartTimes.push(clock.now());
      if (options.handleJob) await options.handleJob(envelope, context);
    },
    onJobDeadLettered: async (input) => {
      deadLetterCalls.push(input);
      if (options.onJobDeadLettered) await options.onJobDeadLettered(input);
    },
    log: () => {},
    createCommandClient: () => redis.newConnection(),
    clock,
    sleep: options.sleep ?? sleepThatMovesTime(clock),
  });
  runningConsumers.push(consumer);

  return { clock, redis, consumer, attemptsSeen, contextsSeen, handlerStartTimes, deadLetterCalls };
}

async function addEnvelopeToStream(redis: FakeRedisCommandClient, envelope: unknown) {
  const json = typeof envelope === 'string' ? envelope : JSON.stringify(envelope);
  return (await redis.send('XADD', [
    streamKey,
    'MAXLEN',
    '~',
    '100000',
    '*',
    'envelope',
    json,
  ])) as string;
}

/** Puts an entry in the pending list of a worker that then "crashes" (never acknowledges). */
async function leaveEntryPendingForCrashedWorker(redis: FakeRedisCommandClient, envelope: unknown) {
  try {
    await redis.send('XGROUP', ['CREATE', streamKey, groupName, '0', 'MKSTREAM']);
  } catch {
    // The group already exists.
  }
  await addEnvelopeToStream(redis, envelope);
  await redis.send('XREADGROUP', [
    'GROUP',
    groupName,
    'crashed-worker',
    'COUNT',
    '1',
    'BLOCK',
    '5',
    'STREAMS',
    streamKey,
    '>',
  ]);
}

async function waitUntil(condition: () => boolean, timeoutMs = 3_000) {
  const startedAt = Date.now();
  while (!condition()) {
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error('Timed out waiting for the condition.');
    }
    await waitRealMilliseconds(2);
  }
}

function deadLetterEntries(redis: FakeRedisCommandClient) {
  return redis.streamEntries(deadStreamKey);
}

function createDeferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((innerResolve, innerReject) => {
    resolve = innerResolve;
    reject = innerReject;
  });
  return { promise, resolve, reject };
}

describe('RedisStreamJobConsumer', () => {
  // TP05 (R5, E11)
  test('TP05 starting against a consumer group that already exists still reads jobs', async () => {
    const clock = new FakeClock(start);
    const redis = new FakeRedisCommandClient(clock);
    await redis.send('XGROUP', ['CREATE', streamKey, groupName, '0', 'MKSTREAM']);
    const first = buildConsumerHarness({ clock, redis });
    const second = buildConsumerHarness({ clock, redis });

    await first.consumer.start();
    await second.consumer.start();
    await addEnvelopeToStream(redis, buildEnvelope());

    await waitUntil(() => first.attemptsSeen.length + second.attemptsSeen.length === 1);
    await waitUntil(() => redis.streamEntries(streamKey).length === 0);
    expect([...first.attemptsSeen, ...second.attemptsSeen]).toEqual([1]);
  });

  // TP06 (R6)
  test('TP06 a successful job gets a context and is then removed from the stream and pending list', async () => {
    const harness = buildConsumerHarness();
    await addEnvelopeToStream(harness.redis, buildEnvelope({ jobId: 'job-42', attempt: 1 }));

    await harness.consumer.start();

    await waitUntil(() => harness.attemptsSeen.length === 1);
    await waitUntil(() => harness.redis.streamEntries(streamKey).length === 0);
    const context = harness.contextsSeen[0]!;
    expect(context.jobId).toBe('job-42');
    expect(context.attempt).toBe(1);
    expect(context.workerName).toBe(`test-worker-${hostname()}-${process.pid}-0`);
    expect(typeof context.extendLease).toBe('function');
    expect(harness.redis.pendingEntries(streamKey, groupName)).toEqual([]);
    expect(deadLetterEntries(harness.redis)).toEqual([]);
  });

  // TP07 (R7, E9)
  test('TP07 a slow job keeps its lease alive so the reclaim loop never takes it', async () => {
    const clock = new FakeClock(start);
    const harness = buildConsumerHarness({
      clock,
      leaseExtendIntervalMs: 5,
      reclaimIdleAfterMs: 10_000,
      sleep: sleepWithoutMovingTime,
      handleJob: async (envelope) => {
        if (envelope.attempt !== 1) return;
        // Six steps of 4 s each: 24 s on the fake clock, far past the 10 s idle limit,
        // with real time in between so the lease timer can fire.
        for (let step = 0; step < 6; step += 1) {
          clock.advanceByMilliseconds(4_000);
          await waitRealMilliseconds(40);
        }
      },
    });
    await addEnvelopeToStream(harness.redis, buildEnvelope());

    await harness.consumer.start();

    await waitUntil(() => harness.redis.streamEntries(streamKey).length === 0, 5_000);
    await waitRealMilliseconds(50);
    expect(harness.attemptsSeen).toEqual([1]);
    expect(deadLetterEntries(harness.redis)).toEqual([]);
  });

  // TP07 (R7) — context.extendLease() renews the lease straight away.
  test('TP07 calling extendLease from the handler renews the lease immediately', async () => {
    const clock = new FakeClock(start);
    const harness = buildConsumerHarness({
      clock,
      leaseExtendIntervalMs: 3_600_000,
      sleep: sleepWithoutMovingTime,
      handleJob: async (_envelope, context) => {
        clock.advanceByMilliseconds(30_000);
        await context.extendLease();
        const pending = harness.redis.pendingEntries(streamKey, groupName);
        leaseRenewedAt.push(pending[0]?.deliveredAtMs ?? -1);
      },
    });
    const leaseRenewedAt: number[] = [];
    await addEnvelopeToStream(harness.redis, buildEnvelope());

    await harness.consumer.start();

    await waitUntil(() => leaseRenewedAt.length === 1);
    expect(leaseRenewedAt[0]).toBe(start.getTime() + 30_000);
  });

  // TP08 (R8, E5)
  test('TP08 a job that fails once is retried as attempt 2 after the first delay and then succeeds', async () => {
    const harness = buildConsumerHarness({
      handleJob: async (envelope) => {
        if (envelope.attempt === 1) throw new Error('The model timed out.');
      },
    });
    await addEnvelopeToStream(harness.redis, buildEnvelope());

    await harness.consumer.start();

    await waitUntil(() => harness.attemptsSeen.length === 2);
    await waitUntil(() => harness.redis.streamEntries(streamKey).length === 0);
    expect(harness.attemptsSeen).toEqual([1, 2]);
    const firstStart = harness.handlerStartTimes[0]!.getTime();
    const secondStart = harness.handlerStartTimes[1]!.getTime();
    expect(secondStart - firstStart).toBeGreaterThanOrEqual(2_000);
    expect(deadLetterEntries(harness.redis)).toEqual([]);
    expect(harness.deadLetterCalls).toEqual([]);
    expect(harness.redis.pendingEntries(streamKey, groupName)).toEqual([]);
  });

  // TP09 (R9, E6)
  test('TP09 a job that always fails is dead-lettered on its last attempt and reported once', async () => {
    const harness = buildConsumerHarness({
      handleJob: async () => {
        throw new Error('Sandbox refused the upload.');
      },
    });
    await addEnvelopeToStream(harness.redis, buildEnvelope({ jobId: 'job-always-fails' }));

    await harness.consumer.start();

    await waitUntil(() => harness.deadLetterCalls.length === 1, 5_000);
    await waitUntil(() => harness.redis.streamEntries(streamKey).length === 0);
    await waitRealMilliseconds(30);
    expect(harness.attemptsSeen).toEqual([1, 2, 3]);
    expect(harness.deadLetterCalls).toHaveLength(1);
    const call = harness.deadLetterCalls[0]!;
    expect(call.envelope?.jobId).toBe('job-always-fails');
    expect(call.envelope?.attempt).toBe(3);
    expect(call.errorMessage).toContain('Sandbox refused the upload.');
    const deadEntries = deadLetterEntries(harness.redis);
    expect(deadEntries).toHaveLength(1);
    expect((JSON.parse(deadEntries[0]!.fields.envelope!) as Record<string, unknown>).attempt).toBe(
      3
    );
    expect(deadEntries[0]!.fields.error).toContain('Sandbox refused the upload.');
    expect(typeof deadEntries[0]!.fields.failedAt).toBe('string');
    expect(typeof deadEntries[0]!.fields.sourceEntryId).toBe('string');
    expect(harness.redis.pendingEntries(streamKey, groupName)).toEqual([]);
  });

  // TP10 (R9, E7)
  test('TP10 a permanent failure on attempt 1 is dead-lettered without a retry', async () => {
    const harness = buildConsumerHarness({
      handleJob: async () => {
        throw new PermanentJobFailure('Unknown job kind.');
      },
    });
    await addEnvelopeToStream(harness.redis, buildEnvelope());

    await harness.consumer.start();

    await waitUntil(() => deadLetterEntries(harness.redis).length === 1);
    await waitRealMilliseconds(30);
    expect(harness.attemptsSeen).toEqual([1]);
    expect(harness.deadLetterCalls[0]?.errorMessage).toContain('Unknown job kind.');
    expect(harness.redis.streamEntries(streamKey)).toEqual([]);
  });

  // TP11 (R9, E3, E4)
  test('TP11 a poison entry and an entry with an invalid payload are dead-lettered without running the handler', async () => {
    const harness = buildConsumerHarness();
    await addEnvelopeToStream(harness.redis, '{this is not json');
    await addEnvelopeToStream(
      harness.redis,
      buildEnvelope({ jobId: 'job-bad', payload: { kind: 42 } })
    );

    await harness.consumer.start();

    await waitUntil(() => deadLetterEntries(harness.redis).length === 2);
    await waitRealMilliseconds(30);
    expect(harness.attemptsSeen).toEqual([]);
    expect(harness.redis.streamEntries(streamKey)).toEqual([]);
    expect(harness.redis.pendingEntries(streamKey, groupName)).toEqual([]);
    expect(harness.deadLetterCalls).toHaveLength(2);
    expect(harness.deadLetterCalls[0]!.envelope).toBeNull();
    expect(harness.deadLetterCalls[0]!.rawEntry).toContain('{this is not json');
    expect(harness.deadLetterCalls[1]!.errorMessage).toContain('The payload has no kind.');
  });

  // TP12 (R9, E13)
  test('TP12 a dead-letter callback that throws does not stop the entry from being acknowledged', async () => {
    const harness = buildConsumerHarness({
      handleJob: async () => {
        throw new PermanentJobFailure('Bad input.');
      },
      onJobDeadLettered: async () => {
        throw new Error('The database is down.');
      },
    });
    await addEnvelopeToStream(harness.redis, buildEnvelope());

    await harness.consumer.start();

    await waitUntil(() => harness.deadLetterCalls.length === 1);
    await waitUntil(() => harness.redis.streamEntries(streamKey).length === 0);
    await waitRealMilliseconds(30);
    expect(harness.redis.pendingEntries(streamKey, groupName)).toEqual([]);
    expect(harness.attemptsSeen).toEqual([1]);
    expect(deadLetterEntries(harness.redis)).toHaveLength(1);
  });

  // TP13 (R10, E12)
  test('TP13 a retry entry is held until the clock passes its availableAt', async () => {
    const harness = buildConsumerHarness();
    const availableAt = new Date(start.getTime() + 5_000);
    await addEnvelopeToStream(
      harness.redis,
      buildEnvelope({ attempt: 2, availableAt: availableAt.toISOString() })
    );

    await harness.consumer.start();

    await waitUntil(() => harness.attemptsSeen.length === 1);
    expect(harness.handlerStartTimes[0]!.getTime()).toBeGreaterThanOrEqual(availableAt.getTime());
  });

  // TP14 (R11, E8)
  test('TP14 an entry left pending by a crashed worker is retried as the next attempt', async () => {
    const clock = new FakeClock(start);
    const redis = new FakeRedisCommandClient(clock);
    await leaveEntryPendingForCrashedWorker(
      redis,
      buildEnvelope({ jobId: 'job-crashed', attempt: 1 })
    );
    clock.advanceByMilliseconds(61_000);
    const harness = buildConsumerHarness({ clock, redis, reclaimIdleAfterMs: 60_000 });

    await harness.consumer.start();

    await waitUntil(() => harness.attemptsSeen.length === 1, 5_000);
    await waitUntil(() => redis.streamEntries(streamKey).length === 0);
    expect(harness.attemptsSeen).toEqual([2]);
    expect(harness.contextsSeen[0]!.jobId).toBe('job-crashed');
    expect(deadLetterEntries(redis)).toEqual([]);
    expect(redis.pendingEntries(streamKey, groupName)).toEqual([]);
  });

  // TP14 (R11, E8)
  test('TP14 a job that crashed its worker on the last attempt ends in the dead stream', async () => {
    const clock = new FakeClock(start);
    const redis = new FakeRedisCommandClient(clock);
    await leaveEntryPendingForCrashedWorker(
      redis,
      buildEnvelope({ jobId: 'job-crashes', attempt: 3 })
    );
    clock.advanceByMilliseconds(61_000);
    const harness = buildConsumerHarness({ clock, redis, reclaimIdleAfterMs: 60_000 });

    await harness.consumer.start();

    await waitUntil(() => deadLetterEntries(redis).length === 1, 5_000);
    await waitUntil(() => harness.deadLetterCalls.length === 1);
    expect(harness.attemptsSeen).toEqual([]);
    expect(harness.deadLetterCalls[0]!.envelope?.jobId).toBe('job-crashes');
    expect(harness.deadLetterCalls[0]!.errorMessage).toContain('stopped before finishing');
    expect(redis.streamEntries(streamKey)).toEqual([]);
    expect(redis.pendingEntries(streamKey, groupName)).toEqual([]);
  });

  // TP15 (R12, E10)
  test('TP15 stopping during a running job lets it finish and reads nothing new afterwards', async () => {
    const jobCanFinish = createDeferred();
    const harness = buildConsumerHarness({
      handleJob: async (envelope) => {
        if (envelope.jobId === 'job-running') await jobCanFinish.promise;
      },
    });
    await addEnvelopeToStream(harness.redis, buildEnvelope({ jobId: 'job-running' }));
    await harness.consumer.start();
    await waitUntil(() => harness.attemptsSeen.length === 1);

    const stopping = harness.consumer.stop();
    await addEnvelopeToStream(harness.redis, buildEnvelope({ jobId: 'job-after-stop' }));
    jobCanFinish.resolve();
    await stopping;
    await waitRealMilliseconds(30);

    expect(harness.contextsSeen.map((context) => context.jobId)).toEqual(['job-running']);
    const remaining = harness.redis.streamEntries(streamKey);
    expect(remaining).toHaveLength(1);
    expect((JSON.parse(remaining[0]!.fields.envelope!) as Record<string, unknown>).jobId).toBe(
      'job-after-stop'
    );
    expect(harness.redis.pendingEntries(streamKey, groupName)).toEqual([]);
  });

  // TP16 (R6, R9)
  test('TP16 the reply parser reads the array shape, the map shape and an empty reply', () => {
    const readStreamEntriesFromReply = parserHelpers.readStreamEntriesFromReply;
    expect(typeof readStreamEntriesFromReply).toBe('function');

    const arrayReply = [[streamKey, [['1-0', ['envelope', '{"a":1}', 'extra', 'x']]]]];
    const mapReply = { [streamKey]: [['2-0', ['envelope', '{"b":2}']]] };

    expect(readStreamEntriesFromReply!(arrayReply)).toEqual([
      { entryId: '1-0', fields: { envelope: '{"a":1}', extra: 'x' } },
    ]);
    expect(readStreamEntriesFromReply!(mapReply)).toEqual([
      { entryId: '2-0', fields: { envelope: '{"b":2}' } },
    ]);
    expect(readStreamEntriesFromReply!(null)).toEqual([]);
  });

  // TP16 (R9)
  test('TP16 the envelope reader accepts a full envelope and rejects missing or wrong fields', () => {
    const readEnvelopeFromStreamEntry = parserHelpers.readEnvelopeFromStreamEntry;
    expect(typeof readEnvelopeFromStreamEntry).toBe('function');
    const asEntry = (value: unknown) => ({
      entryId: '1-0',
      fields: { envelope: JSON.stringify(value) },
    });
    const valid = buildEnvelope();

    expect(readEnvelopeFromStreamEntry!(asEntry(valid))).toEqual(valid);
    expect(readEnvelopeFromStreamEntry!(asEntry({ ...valid, jobId: '' }))).toBeNull();
    expect(readEnvelopeFromStreamEntry!(asEntry({ ...valid, attempt: 0 }))).toBeNull();
    expect(readEnvelopeFromStreamEntry!(asEntry({ ...valid, attempt: 1.5 }))).toBeNull();
    expect(readEnvelopeFromStreamEntry!(asEntry({ ...valid, traceId: undefined }))).toBeNull();
    expect(readEnvelopeFromStreamEntry!(asEntry({ ...valid, availableAt: 5 }))).toBeNull();
    const { payload: _payload, ...withoutPayload } = valid;
    expect(readEnvelopeFromStreamEntry!(asEntry(withoutPayload))).toBeNull();
    expect(
      readEnvelopeFromStreamEntry!({ entryId: '1-0', fields: { envelope: '{broken' } })
    ).toBeNull();
  });

  // TP27 (R9) — from edge-case review: JSON that is not an object, and an entry with no envelope field.
  test('TP27 the envelope reader returns null for JSON null, numbers, arrays and a missing field', () => {
    const readEnvelopeFromStreamEntry = parserHelpers.readEnvelopeFromStreamEntry;
    expect(typeof readEnvelopeFromStreamEntry).toBe('function');

    for (const json of ['null', '42', '[1,2]', '"text"']) {
      expect(
        readEnvelopeFromStreamEntry!({ entryId: '1-0', fields: { envelope: json } })
      ).toBeNull();
    }
    expect(readEnvelopeFromStreamEntry!({ entryId: '1-0', fields: { foo: 'bar' } })).toBeNull();
  });

  // TP27 (R9) — from edge-case review.
  test('TP27 an entry with no envelope field is dead-lettered once and acknowledged', async () => {
    const harness = buildConsumerHarness();
    await harness.redis.send('XADD', [streamKey, 'MAXLEN', '~', '100000', '*', 'foo', 'bar']);

    await harness.consumer.start();

    await waitUntil(() => deadLetterEntries(harness.redis).length === 1);
    await waitRealMilliseconds(30);
    expect(harness.attemptsSeen).toEqual([]);
    expect(harness.deadLetterCalls).toHaveLength(1);
    expect(harness.deadLetterCalls[0]!.envelope).toBeNull();
    expect(harness.deadLetterCalls[0]!.rawEntry).toContain('bar');
    expect(typeof deadLetterEntries(harness.redis)[0]!.fields.envelope).toBe('string');
    expect(harness.redis.streamEntries(streamKey)).toEqual([]);
    expect(harness.redis.pendingEntries(streamKey, groupName)).toEqual([]);
  });

  // TP24 (R6, R11) — from edge-case review: a job whose handler succeeded is never run again
  // because the acknowledgement hit a Redis blip.
  test('TP24 a successful job is not retried when its acknowledgement fails once', async () => {
    const clock = new FakeClock(start);
    const redis = new FakeRedisCommandClient(clock);
    const harness = buildConsumerHarness({ clock, redis, reclaimIdleAfterMs: 60_000 });
    redis.failNextCommand('XACK', new Error('Connection reset by peer'));
    await addEnvelopeToStream(redis, buildEnvelope());

    await harness.consumer.start();

    await waitUntil(() => harness.attemptsSeen.length >= 1);
    // Give the reclaim loop time to pass the 60 s idle limit on the fake clock several times.
    await waitRealMilliseconds(400);
    expect(harness.attemptsSeen).toEqual([1]);
    expect(harness.deadLetterCalls).toEqual([]);
    expect(deadLetterEntries(redis)).toEqual([]);
    expect(redis.streamEntries(streamKey)).toEqual([]);
    expect(redis.pendingEntries(streamKey, groupName)).toEqual([]);
  });

  // TP25 (R12) — from edge-case review: stop() while a retry is waiting for its availableAt.
  test('TP25 stopping while a retry waits for its time leaves it pending and never runs it', async () => {
    const harness = buildConsumerHarness({ sleep: sleepWithoutMovingTime });
    await addEnvelopeToStream(
      harness.redis,
      buildEnvelope({ attempt: 2, availableAt: new Date(start.getTime() + 50_000).toISOString() })
    );
    await harness.consumer.start();
    await waitUntil(() => harness.redis.pendingEntries(streamKey, groupName).length === 1);

    await harness.consumer.stop();
    harness.clock.advanceByMilliseconds(60_000);
    await waitRealMilliseconds(100);

    expect(harness.attemptsSeen).toEqual([]);
    expect(harness.redis.streamEntries(streamKey)).toHaveLength(1);
    expect(harness.redis.pendingEntries(streamKey, groupName)).toHaveLength(1);
  });

  // TP26 (R7, R11) — from edge-case review: a worker whose lease was taken by the reclaimer must
  // not start a second retry chain when its own handler fails later.
  test('TP26 a worker that lost its lease does not schedule a second retry', async () => {
    const clock = new FakeClock(start);
    const firstAttemptMayFail = createDeferred();
    const harness = buildConsumerHarness({
      clock,
      leaseExtendIntervalMs: 3_600_000,
      reclaimIdleAfterMs: 60_000,
      sleep: sleepWithoutMovingTime,
      handleJob: async (envelope) => {
        if (envelope.attempt === 1) {
          await firstAttemptMayFail.promise;
          throw new Error('Failed after the lease was lost.');
        }
      },
    });
    await addEnvelopeToStream(harness.redis, buildEnvelope());
    await harness.consumer.start();
    await waitUntil(() => harness.attemptsSeen.length === 1);

    // The worker looks dead to the reclaimer: no lease extension for 61 s.
    clock.advanceByMilliseconds(61_000);
    await waitUntil(() =>
      harness.redis
        .streamEntries(streamKey)
        .some(
          (entry) => (JSON.parse(entry.fields.envelope!) as Record<string, unknown>).attempt === 2
        )
    );
    firstAttemptMayFail.resolve();
    await waitRealMilliseconds(50);
    clock.advanceByMilliseconds(40_000);
    await waitUntil(() => harness.attemptsSeen.length >= 2);
    await waitRealMilliseconds(200);

    expect(harness.attemptsSeen).toEqual([1, 2]);
    expect(harness.redis.streamEntries(streamKey)).toEqual([]);
    expect(deadLetterEntries(harness.redis)).toEqual([]);
  });

  // TP29 (R10) — from edge-case review: a retry far in the future waits at most 60 s.
  test('TP29 a retry whose availableAt is ten minutes away runs after at most the maximum wait', async () => {
    const harness = buildConsumerHarness();
    const availableAt = new Date(start.getTime() + 10 * 60_000);
    await addEnvelopeToStream(
      harness.redis,
      buildEnvelope({ attempt: 2, availableAt: availableAt.toISOString() })
    );

    await harness.consumer.start();

    await waitUntil(() => harness.attemptsSeen.length === 1, 5_000);
    expect(harness.handlerStartTimes[0]!.getTime()).toBeLessThan(availableAt.getTime());
  });
});
