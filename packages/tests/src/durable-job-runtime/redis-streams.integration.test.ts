// Spec 01 against a real Redis. Skipped when `PING` does not answer within 500 ms.
// Run: docker compose up -d redis && REDIS_URL=redis://localhost:6379 bun test <this file>
// Spec 01 against a real Redis. Skipped when `PING` does not answer within 500 ms.
// Run: docker compose up -d redis && REDIS_URL=redis://localhost:6379 bun test <this file>
// Spec 01 against a real Redis. Skipped when `PING` does not answer within 500 ms.
// Run: docker compose up -d redis && REDIS_URL=redis://localhost:6379 bun test <this file>
// Spec 01 against a real Redis. Skipped when `PING` does not answer within 500 ms.
// Run: docker compose up -d redis && REDIS_URL=redis://localhost:6379 bun test <this file>
import { RedisClient } from 'bun';
import { afterAll, describe, expect, test } from 'bun:test';

import {
  createJobEventStreamReader,
  createJobEventStreamWriter,
} from '@repo/durable-job-runtime/src/events/job-event-stream.ts';
import { RedisStreamJobConsumer } from '@repo/durable-job-runtime/src/queue/redis-stream-job-consumer.ts';
import { RedisStreamJobQueue } from '@repo/durable-job-runtime/src/queue/redis-stream-job-queue.ts';

import { isRedisReachable, testRedisUrl } from './__tests__/redis-availability';

import type {
  JobEnvelope,
  PublishedStreamEvent,
} from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

const redisIsReachable = await isRedisReachable();
const runId = crypto.randomUUID();
const keysToDelete: string[] = [];

type SamplePayload = { kind: string };
type SampleEvent = { type: string; jobId: string; step?: number };

/** Accepts `{ type, jobId, step? }`; throws like a zod event parser otherwise. */
function parseSampleEvent(raw: unknown): SampleEvent {
  if (
    typeof raw === 'object' &&
    raw !== null &&
    'type' in raw &&
    typeof raw.type === 'string' &&
    'jobId' in raw &&
    typeof raw.jobId === 'string'
  ) {
    const step = 'step' in raw && typeof raw.step === 'number' ? raw.step : undefined;
    return step === undefined
      ? { type: raw.type, jobId: raw.jobId }
      : { type: raw.type, jobId: raw.jobId, step };
  }
  throw new Error('not a sample event');
}

/** Real sleep, but never longer than 50 ms so the reclaim loop runs often in tests. */
const shortRealSleep = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, Math.min(milliseconds, 50)));

async function waitUntil(condition: () => boolean, timeoutMs = 5_000) {
  const startedAt = Date.now();
  while (!condition()) {
    if (Date.now() - startedAt > timeoutMs) throw new Error('Timed out waiting for the condition.');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

function uniqueKey(name: string) {
  const key = `test:${runId}:${name}`;
  keysToDelete.push(key, `${key}:dead`);
  return key;
}

function buildConsumer(
  streamKey: string,
  handleJob: (envelope: JobEnvelope<SamplePayload>) => Promise<void>,
  reclaimIdleAfterMs = 60_000
) {
  return new RedisStreamJobConsumer<SamplePayload>({
    redisUrl: testRedisUrl,
    streamKey,
    groupName: 'integration-workers',
    workerNamePrefix: 'integration',
    concurrency: 1,
    maxAttempts: 3,
    retryDelaysMs: [20, 20, 20],
    leaseExtendIntervalMs: 50,
    reclaimIdleAfterMs,
    blockTimeoutMs: 100,
    parsePayload: (raw) => raw as SamplePayload,
    handleJob: async (envelope) => handleJob(envelope),
    onJobDeadLettered: async () => {},
    log: () => {},
    sleep: shortRealSleep,
  });
}

afterAll(async () => {
  if (!redisIsReachable) return;
  const client = new RedisClient(testRedisUrl);
  for (const key of keysToDelete) await client.send('DEL', [key]);
  client.close();
});

describe.skipIf(!redisIsReachable)('Redis streams against a real Redis', () => {
  // TP23 (R2, R6, R8, R13, R15)
  test('TP23 a job that fails once succeeds on attempt 2 and its events are read back', async () => {
    const jobStream = uniqueKey('jobs');
    const eventStream = uniqueKey('events');
    const queue = new RedisStreamJobQueue<SamplePayload>({
      redisUrl: testRedisUrl,
      streamKey: jobStream,
      defaultDeduplicateForSeconds: 60,
    });
    keysToDelete.push(`dedupe:${jobStream}:job-e2e`);
    const writer = createJobEventStreamWriter(testRedisUrl);
    const reader = createJobEventStreamReader(testRedisUrl);
    const attemptsSeen: number[] = [];
    const consumer = buildConsumer(jobStream, async (envelope) => {
      attemptsSeen.push(envelope.attempt);
      await writer.appendEvent<SampleEvent>({
        streamKey: eventStream,
        pubSubChannel: `${eventStream}:live`,
        event: { type: 'job.attempt', jobId: envelope.jobId, step: envelope.attempt },
      });
      if (envelope.attempt === 1) throw new Error('First attempt fails.');
    });

    await consumer.start();
    try {
      expect((await queue.enqueueJob({ jobId: 'job-e2e', payload: { kind: 'x' } })).status).toBe(
        'enqueued'
      );
      expect((await queue.enqueueJob({ jobId: 'job-e2e', payload: { kind: 'x' } })).status).toBe(
        'duplicate'
      );
      await waitUntil(() => attemptsSeen.length === 2);
    } finally {
      await consumer.stop();
    }

    expect(attemptsSeen).toEqual([1, 2]);
    const events = await reader.readEventsAfter<SampleEvent>({
      streamKey: eventStream,
      afterStreamId: '0-0',
      maxCount: 10,
      parseEvent: parseSampleEvent,
    });
    expect(events.map((stored) => stored.event.step)).toEqual([1, 2]);
  });

  // TP28 (R11) — from edge-case review: the reclaim path parses a real XAUTOCLAIM reply.
  test('TP28 an entry left pending by a crashed worker is reclaimed and retried on real Redis', async () => {
    const jobStream = uniqueKey('reclaim');
    const raw = new RedisClient(testRedisUrl);
    const envelope: JobEnvelope<SamplePayload> = {
      jobId: 'job-crashed',
      attempt: 1,
      enqueuedAt: new Date().toISOString(),
      availableAt: new Date().toISOString(),
      traceId: 'trace-crashed',
      payload: { kind: 'x' },
    };
    await raw.send('XGROUP', ['CREATE', jobStream, 'integration-workers', '0', 'MKSTREAM']);
    await raw.send('XADD', [jobStream, '*', 'envelope', JSON.stringify(envelope)]);
    await raw.send('XREADGROUP', [
      'GROUP',
      'integration-workers',
      'crashed-worker',
      'COUNT',
      '1',
      'STREAMS',
      jobStream,
      '>',
    ]);
    raw.close();
    const attemptsSeen: number[] = [];
    const consumer = buildConsumer(
      jobStream,
      async (job) => {
        attemptsSeen.push(job.attempt);
      },
      100
    );

    await consumer.start();
    try {
      await waitUntil(() => attemptsSeen.length === 1);
    } finally {
      await consumer.stop();
    }

    expect(attemptsSeen).toEqual([2]);
  });

  // TP20 (R16, E17)
  test('TP20 a live subscriber gets stream ids, skips non-JSON and keeps receiving after a reconnect', async () => {
    const eventStream = uniqueKey('live');
    const channel = `${eventStream}:channel`;
    const writer = createJobEventStreamWriter(testRedisUrl);
    const reader = createJobEventStreamReader(testRedisUrl);
    const received: PublishedStreamEvent<SampleEvent>[] = [];
    const unsubscribe = await reader.subscribeToChannel<SampleEvent>({
      channel,
      parseEvent: parseSampleEvent,
      onMessage: (message) => received.push(message),
    });
    const admin = new RedisClient(testRedisUrl);

    try {
      const firstId = await writer.appendEvent<SampleEvent>({
        streamKey: eventStream,
        pubSubChannel: channel,
        event: { type: 'job.progress', jobId: 'job-live', step: 1 },
      });
      await admin.send('PUBLISH', [channel, 'not json at all']);
      await waitUntil(() => received.length === 1);

      // Drop every pub/sub connection; the reader must subscribe again by itself.
      await admin.send('CLIENT', ['KILL', 'TYPE', 'pubsub']);
      let secondId = '';
      await waitUntil(() => {
        if (received.length >= 2) return true;
        void writer
          .appendEvent<SampleEvent>({
            streamKey: eventStream,
            pubSubChannel: channel,
            event: { type: 'job.progress', jobId: 'job-live', step: 2 },
          })
          .then((id) => {
            if (!secondId) secondId = id;
          });
        return false;
      }, 10_000);

      expect(received[0]).toEqual({
        type: 'job.progress',
        jobId: 'job-live',
        step: 1,
        streamId: firstId,
        streamKey: eventStream,
      });
      expect(received[1]!.step).toBe(2);
      expect(typeof received[1]!.streamId).toBe('string');
    } finally {
      await unsubscribe();
      admin.close();
    }
  });

  // TP30 (R16) — from edge-case review: an onMessage that throws does not stop later messages.
  test('TP30 a listener that throws still receives the next message', async () => {
    const eventStream = uniqueKey('throwing-listener');
    const channel = `${eventStream}:channel`;
    const writer = createJobEventStreamWriter(testRedisUrl);
    const reader = createJobEventStreamReader(testRedisUrl);
    const steps: number[] = [];
    const unsubscribe = await reader.subscribeToChannel<SampleEvent>({
      channel,
      parseEvent: parseSampleEvent,
      onMessage: (message) => {
        steps.push(message.step ?? 0);
        if (message.step === 1) throw new Error('The SSE response is already closed.');
      },
    });

    try {
      for (const step of [1, 2]) {
        await writer.appendEvent<SampleEvent>({
          streamKey: eventStream,
          pubSubChannel: channel,
          event: { type: 'job.progress', jobId: 'job-throw', step },
        });
      }
      await waitUntil(() => steps.length === 2);
    } finally {
      await unsubscribe();
    }

    expect(steps).toEqual([1, 2]);
  });
});
