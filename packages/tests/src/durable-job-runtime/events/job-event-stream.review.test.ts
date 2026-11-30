// Review 01 regressions (F1, F9) for the pub/sub side of the job event stream.
//
// `FakeSubscriberClient` copies what the reviewer measured on Bun 1.3.14 against Redis 7: the
// listener list survives a reconnect, every `subscribe(channel, listener)` appends one more copy,
// and `unsubscribe(channel, listener)` removes that exact listener.
// Review 01 regressions (F1, F9) for the pub/sub side of the job event stream.
//
// `FakeSubscriberClient` copies what the reviewer measured on Bun 1.3.14 against Redis 7: the
// listener list survives a reconnect, every `subscribe(channel, listener)` appends one more copy,
// and `unsubscribe(channel, listener)` removes that exact listener.
// Review 01 regressions (F1, F9) for the pub/sub side of the job event stream.
//
// `FakeSubscriberClient` copies what the reviewer measured on Bun 1.3.14 against Redis 7: the
// listener list survives a reconnect, every `subscribe(channel, listener)` appends one more copy,
// and `unsubscribe(channel, listener)` removes that exact listener.
// Review 01 regressions (F1, F9) for the pub/sub side of the job event stream.
//
// `FakeSubscriberClient` copies what the reviewer measured on Bun 1.3.14 against Redis 7: the
// listener list survives a reconnect, every `subscribe(channel, listener)` appends one more copy,
// and `unsubscribe(channel, listener)` removes that exact listener.
import { describe, expect, test } from 'bun:test';

import { createJobEventStreamReader } from '@repo/durable-job-runtime/src/events/job-event-stream.ts';

import { FakeRedisCommandClient } from '../__tests__/fake-redis-command-client';
import { FakeClock } from '../testing/fake-clock';

import type { RedisSubscriberClient } from '@repo/shared-types/durable-job-runtime/events/job-event-stream';

const channel = 'codegen:events';
type SampleEvent = { type: string; jobId: string; message?: string };

/** Accepts `{ type, jobId, message? }`; throws like a zod event parser otherwise. */
function parseSampleEvent(raw: unknown): SampleEvent {
  if (
    typeof raw === 'object' &&
    raw !== null &&
    'type' in raw &&
    typeof raw.type === 'string' &&
    'jobId' in raw &&
    typeof raw.jobId === 'string'
  ) {
    const message = 'message' in raw && typeof raw.message === 'string' ? raw.message : undefined;
    return message === undefined
      ? { type: raw.type, jobId: raw.jobId }
      : { type: raw.type, jobId: raw.jobId, message };
  }
  throw new Error('not a sample event');
}

class FakeSubscriberClient implements RedisSubscriberClient {
  onconnect: (() => void) | null = null;
  onclose: ((error: Error) => void) | null = null;
  isClosed = false;
  failNextSubscribe: Error | null = null;
  failNextUnsubscribe: Error | null = null;
  private readonly listeners = new Map<string, ((message: string) => void)[]>();

  async subscribe(name: string, listener: (message: string) => void): Promise<number> {
    if (this.failNextSubscribe) {
      const error = this.failNextSubscribe;
      this.failNextSubscribe = null;
      throw error;
    }
    this.listeners.set(name, [...(this.listeners.get(name) ?? []), listener]);
    return 1;
  }

  async unsubscribe(name: string, listener?: (message: string) => void): Promise<void> {
    if (this.failNextUnsubscribe) {
      const error = this.failNextUnsubscribe;
      this.failNextUnsubscribe = null;
      throw error;
    }
    if (!listener) {
      this.listeners.delete(name);
      return;
    }
    this.listeners.set(
      name,
      (this.listeners.get(name) ?? []).filter((candidate) => candidate !== listener)
    );
  }

  close(): void {
    this.isClosed = true;
  }

  /** The socket dropped and Bun reconnected it. */
  simulateReconnect(): void {
    this.onclose?.(new Error('Connection closed'));
    this.onconnect?.();
  }

  publish(name: string, message: string): void {
    for (const listener of this.listeners.get(name) ?? []) listener(message);
  }
}

function buildReader(subscriber: FakeSubscriberClient) {
  const redis = new FakeRedisCommandClient(new FakeClock(new Date('2026-11-28T10:00:00.000Z')));
  return createJobEventStreamReader(
    'redis://unused-in-unit-tests',
    () => redis.newConnection(),
    () => subscriber
  );
}

async function letPendingWorkFinish(): Promise<void> {
  for (let turn = 0; turn < 5; turn += 1) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

function liveMessage(streamId: string): string {
  return JSON.stringify({ type: 'codegen.progress', jobId: 'job-1', streamId, streamKey: 's' });
}

describe('subscribeToChannel (review 01)', () => {
  // F1 · R16, E17
  test('after two reconnects each live event still reaches the listener exactly once', async () => {
    const subscriber = new FakeSubscriberClient();
    const received: string[] = [];
    await buildReader(subscriber).subscribeToChannel<SampleEvent>({
      channel,
      parseEvent: parseSampleEvent,
      onMessage: (message) => received.push(message.streamId),
    });

    subscriber.simulateReconnect();
    await letPendingWorkFinish();
    subscriber.simulateReconnect();
    await letPendingWorkFinish();
    subscriber.publish(channel, liveMessage('7-0'));

    expect(received).toEqual(['7-0']);
  });

  // F9
  test('a subscribe that fails closes its dedicated connection', async () => {
    const subscriber = new FakeSubscriberClient();
    subscriber.failNextSubscribe = new Error('Connection timeout reached after 2000ms');

    await expect(
      buildReader(subscriber).subscribeToChannel<SampleEvent>({
        channel,
        parseEvent: parseSampleEvent,
        onMessage: () => {},
      })
    ).rejects.toThrow('Connection timeout reached after 2000ms');
    expect(subscriber.isClosed).toBe(true);
  });

  // F9
  test('stopping closes the connection even when unsubscribe fails on a dropped socket', async () => {
    const subscriber = new FakeSubscriberClient();
    const stopListening = await buildReader(subscriber).subscribeToChannel<SampleEvent>({
      channel,
      parseEvent: parseSampleEvent,
      onMessage: () => {},
    });
    subscriber.failNextUnsubscribe = new Error('Connection closed');

    await expect(stopListening()).rejects.toThrow('Connection closed');
    expect(subscriber.isClosed).toBe(true);
  });

  test('a live message that is not JSON, lacks its stream id, or has the wrong shape is skipped', async () => {
    const subscriber = new FakeSubscriberClient();
    const received: string[] = [];
    await buildReader(subscriber).subscribeToChannel<SampleEvent>({
      channel,
      parseEvent: parseSampleEvent,
      onMessage: (message) => received.push(`${message.jobId}@${message.streamId}`),
    });

    subscriber.publish(channel, 'not json');
    subscriber.publish(channel, JSON.stringify({ type: 'codegen.progress', jobId: 'job-1' }));
    subscriber.publish(
      channel,
      JSON.stringify({ type: 'codegen.progress', jobId: 7, streamId: '1-0', streamKey: 's' })
    );
    subscriber.publish(channel, liveMessage('2-0'));

    expect(received).toEqual(['job-1@2-0']);
  });

  test('a listener that throws does not stop the next message', async () => {
    const subscriber = new FakeSubscriberClient();
    const received: string[] = [];
    await buildReader(subscriber).subscribeToChannel<SampleEvent>({
      channel,
      parseEvent: parseSampleEvent,
      onMessage: (message) => {
        if (message.streamId === '1-0') throw new Error('listener exploded');
        received.push(message.streamId);
      },
    });

    subscriber.publish(channel, liveMessage('1-0'));
    subscriber.publish(channel, liveMessage('2-0'));

    expect(received).toEqual(['2-0']);
  });
});
