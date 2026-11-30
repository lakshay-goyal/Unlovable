import { describe, expect, test } from 'bun:test';

import { RedisStreamJobQueue } from '@repo/durable-job-runtime/src/queue/redis-stream-job-queue.ts';

import { FakeRedisCommandClient } from '../__tests__/fake-redis-command-client';
import { FakeClock } from '../testing/fake-clock';

import type { JobEnvelope } from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

const start = new Date('2026-11-28T10:00:00.000Z');
const streamKey = 'stream:jobs:test';

type SamplePayload = { kind: 'sample'; projectId: string };

function buildQueue() {
  const clock = new FakeClock(start);
  const redis = new FakeRedisCommandClient(clock);
  const queue = new RedisStreamJobQueue<SamplePayload>({
    redisUrl: 'redis://unused-in-unit-tests',
    streamKey,
    defaultDeduplicateForSeconds: 60,
    createCommandClient: () => redis.newConnection(),
    clock,
  });
  return { clock, redis, queue };
}

function envelopesIn(redis: FakeRedisCommandClient): JobEnvelope<SamplePayload>[] {
  return redis
    .streamEntries(streamKey)
    .map((entry) => JSON.parse(entry.fields.envelope!) as JobEnvelope<SamplePayload>);
}

describe('RedisStreamJobQueue', () => {
  // TP02 (R2)
  test('TP02 enqueuing a new job adds one stream entry holding an attempt-1 envelope', async () => {
    const { redis, queue } = buildQueue();

    const result = await queue.enqueueJob({
      jobId: 'job-1',
      payload: { kind: 'sample', projectId: 'project-1' },
      traceId: 'trace-1',
    });

    expect(result.status).toBe('enqueued');
    const entries = redis.streamEntries(streamKey);
    expect(entries).toHaveLength(1);
    expect(result.streamEntryId).toBe(entries[0]!.entryId);
    expect(Object.keys(entries[0]!.fields)).toEqual(['envelope']);
    expect(envelopesIn(redis)[0]).toEqual({
      jobId: 'job-1',
      attempt: 1,
      enqueuedAt: start.toISOString(),
      availableAt: start.toISOString(),
      traceId: 'trace-1',
      payload: { kind: 'sample', projectId: 'project-1' },
    });
  });

  // TP02 (R2)
  test('TP02 a job enqueued without a trace id gets a generated one', async () => {
    const { redis, queue } = buildQueue();

    await queue.enqueueJob({ jobId: 'job-1', payload: { kind: 'sample', projectId: 'p' } });

    const traceId = envelopesIn(redis)[0]!.traceId;
    expect(typeof traceId).toBe('string');
    expect(traceId.length).toBeGreaterThan(0);
  });

  // TP03 (R3, E1)
  test('TP03 enqueuing the same job id twice reports a duplicate and leaves one entry', async () => {
    const { redis, queue } = buildQueue();
    const input = { jobId: 'job-1', payload: { kind: 'sample' as const, projectId: 'p' } };

    const first = await queue.enqueueJob(input);
    const second = await queue.enqueueJob(input);

    expect(first.status).toBe('enqueued');
    expect(second).toEqual({ status: 'duplicate', streamEntryId: null });
    expect(redis.streamEntries(streamKey)).toHaveLength(1);
  });

  // TP03 (R2, R3) — the deduplication window ends after defaultDeduplicateForSeconds.
  test('TP03 the same job id is accepted again once the deduplication window has passed', async () => {
    const { clock, redis, queue } = buildQueue();
    const input = { jobId: 'job-1', payload: { kind: 'sample' as const, projectId: 'p' } };

    await queue.enqueueJob(input);
    clock.advanceByMilliseconds(59_000);
    expect((await queue.enqueueJob(input)).status).toBe('duplicate');
    clock.advanceByMilliseconds(1_000);
    expect((await queue.enqueueJob(input)).status).toBe('enqueued');
    expect(redis.streamEntries(streamKey)).toHaveLength(2);
  });

  // TP03 (R2) — a per-call window overrides the default.
  test('TP03 a per-job deduplication window overrides the default one', async () => {
    const { clock, queue } = buildQueue();
    const input = {
      jobId: 'job-1',
      payload: { kind: 'sample' as const, projectId: 'p' },
      deduplicateForSeconds: 5,
    };

    await queue.enqueueJob(input);
    clock.advanceByMilliseconds(5_000);

    expect((await queue.enqueueJob(input)).status).toBe('enqueued');
  });

  // TP04 (R4, E2)
  test('TP04 when adding to the stream fails the error is thrown and a retry is accepted', async () => {
    const { redis, queue } = buildQueue();
    const input = { jobId: 'job-1', payload: { kind: 'sample' as const, projectId: 'p' } };
    const redisRestarted = new Error('Connection closed by Redis');
    redis.failNextCommand('XADD', redisRestarted);

    let thrown: unknown = null;
    try {
      await queue.enqueueJob(input);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBe(redisRestarted);
    expect(redis.streamEntries(streamKey)).toHaveLength(0);
    const retry = await queue.enqueueJob(input);
    expect(retry.status).toBe('enqueued');
    expect(redis.streamEntries(streamKey)).toHaveLength(1);
  });
});
