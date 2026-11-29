import { describe, expect, test } from 'bun:test';

import * as pipelineRuntime from '@repo/durable-job-runtime/src/index.ts';

import type { JsonQueueClient } from '@repo/shared-types/durable-job-runtime/index';

describe('@repo/durable-job-runtime exports', () => {
  test('the legacy BLPOP QueueRouter is no longer exported (jobs go through Redis Streams)', () => {
    expect('QueueRouter' in pipelineRuntime).toBe(false);
  });

  test('the orchestrator WebSocket helpers and the stream queue are still exported', () => {
    expect(typeof pipelineRuntime.RedisJsonEventSubscriber).toBe('function');
    expect(typeof pipelineRuntime.JobEventWebSocketRegistry).toBe('function');
    expect(typeof pipelineRuntime.RedisStreamJobQueue).toBe('function');
    expect(typeof pipelineRuntime.RedisStreamJobConsumer).toBe('function');
  });
});

type RelayedEvent = { type: string; jobId: string };

/** Accepts `{ type, jobId }`; throws like a zod event parser otherwise. */
function parseRelayedEvent(raw: unknown): RelayedEvent {
  if (
    typeof raw === 'object' &&
    raw !== null &&
    'type' in raw &&
    typeof raw.type === 'string' &&
    'jobId' in raw &&
    typeof raw.jobId === 'string'
  ) {
    return { type: raw.type, jobId: raw.jobId };
  }
  throw new Error('not a relayed event');
}

/** A JsonQueueClient whose subscription is driven by the test: `deliver` hands it a decoded message. */
function createFakeSubscriptionClient() {
  let listener: ((value: unknown, channel: string) => void | Promise<void>) | null = null;
  const client: JsonQueueClient = {
    blockingPopJson: async () => null,
    pushJson: async () => 0,
    publishJson: async () => 0,
    subscribeJson: async <TValue>(
      channel: string,
      next: (value: TValue, channel: string) => void | Promise<void>
    ) => {
      listener = (value, messageChannel) => next(value as TValue, messageChannel);
      return channel;
    },
    disconnect: () => undefined,
  };
  return {
    client,
    deliver: (value: unknown) => listener?.(value, 'plans:events'),
  };
}

describe('RedisJsonEventSubscriber', () => {
  function startSubscriber(onEvent: (event: RelayedEvent) => void) {
    const fake = createFakeSubscriptionClient();
    const logs: Array<{ level: string; stage: string; fields?: Record<string, unknown> }> = [];
    const subscriber = new pipelineRuntime.RedisJsonEventSubscriber<RelayedEvent>({
      channel: 'plans:events',
      redisRetryMs: 0,
      createClient: () => fake.client,
      parseEvent: parseRelayedEvent,
      onEvent,
      log: (level, stage, fields) => logs.push({ level, stage, fields }),
      subscribeFailedStage: 'test.subscribe.failed',
      invalidEventStage: 'test.event.invalid',
      listenerFailedStage: 'test.event.listener_failed',
    });
    return { fake, logs, started: subscriber.start() };
  }

  test('a malformed message is logged and skipped, and the next valid one is relayed', async () => {
    const relayed: string[] = [];
    const { fake, logs, started } = startSubscriber((event) => relayed.push(event.jobId));
    await started;

    expect(() => fake.deliver({ type: 'queued' })).not.toThrow();
    expect(() => fake.deliver('not an object')).not.toThrow();
    await fake.deliver({ type: 'queued', jobId: 'job-2' });

    expect(relayed).toEqual(['job-2']);
    expect(logs.filter((entry) => entry.stage === 'test.event.invalid')).toHaveLength(2);
    expect(logs.find((entry) => entry.stage === 'test.event.invalid')?.fields).toMatchObject({
      channel: 'plans:events',
      eventType: 'queued',
      error: 'not a relayed event',
    });
  });

  test('a listener that throws is logged and does not stop later events', async () => {
    const relayed: string[] = [];
    const { fake, logs, started } = startSubscriber((event) => {
      if (event.jobId === 'job-1') throw new Error('socket gone');
      relayed.push(event.jobId);
    });
    await started;

    expect(() => fake.deliver({ type: 'queued', jobId: 'job-1' })).not.toThrow();
    await fake.deliver({ type: 'queued', jobId: 'job-2' });

    expect(relayed).toEqual(['job-2']);
    expect(
      logs.find((entry) => entry.stage === 'test.event.listener_failed')?.fields
    ).toMatchObject({ eventType: 'queued', error: 'socket gone' });
  });
});
