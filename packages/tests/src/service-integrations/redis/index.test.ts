import { describe, expect, test } from 'bun:test';

import { RedisJsonClient } from '@repo/service-integrations/src/redis/index.ts';

/** The slice of Bun's RedisClient that RedisJsonClient touches, driven by the test. */
class FakeBunRedisClient {
  connected = true;
  onconnect: (() => void) | null = null;
  onclose: ((error: Error) => void) | null = null;
  queued: string[] = [];
  private handler: ((message: string, channel: string) => void) | null = null;

  async connect(): Promise<void> {}
  close(): void {}

  async blpop(queue: string): Promise<[string, string] | null> {
    const next = this.queued.shift();
    return next === undefined ? null : [queue, next];
  }

  async subscribe(_channel: string, handler: (message: string, channel: string) => void) {
    this.handler = handler;
    return 1;
  }

  deliver(message: string): void {
    this.handler?.(message, 'plans:events');
  }
}

/** A real RedisJsonClient whose two Bun connections are replaced by fakes. */
function createClientWithFakes() {
  const logs: Array<{ level: string; stage: string }> = [];
  const client = new RedisJsonClient('redis://unused-in-unit-tests:1', (level, stage) => {
    logs.push({ level, stage });
  });
  const command = new FakeBunRedisClient();
  const subscriber = new FakeBunRedisClient();
  Object.assign(client, { client: command, subscriber });
  /** Stages logged at `level`, in order. */
  const loggedStages = (level: string) =>
    logs.filter((entry) => entry.level === level).map((entry) => entry.stage);
  return { client, command, subscriber, loggedStages };
}

type Job = { jobId: string };

function parseJob(raw: unknown): Job {
  if (typeof raw === 'object' && raw !== null && 'jobId' in raw && typeof raw.jobId === 'string') {
    return { jobId: raw.jobId };
  }
  throw new Error('not a job');
}

async function letPendingWorkFinish(): Promise<void> {
  for (let turn = 0; turn < 5; turn += 1) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

describe('RedisJsonClient.blockingPopJson', () => {
  test('returns the parsed value when it passes the parser', async () => {
    const { client, command } = createClientWithFakes();
    command.queued.push(JSON.stringify({ jobId: 'job-1', extra: true }));

    expect(await client.blockingPopJson('q', 1, parseJob)).toEqual({ jobId: 'job-1' });
  });

  test('a value that is not JSON is logged and dropped instead of throwing', async () => {
    const { client, command, loggedStages } = createClientWithFakes();
    command.queued.push('{broken');

    expect(await client.blockingPopJson('q', 1, parseJob)).toBeNull();
    expect(loggedStages('warn')).toEqual(['redis.blpop.invalid_value']);
  });

  test('a value the parser rejects is logged and dropped', async () => {
    const { client, command, loggedStages } = createClientWithFakes();
    command.queued.push(JSON.stringify({ jobId: 42 }));

    expect(await client.blockingPopJson('q', 1, parseJob)).toBeNull();
    expect(loggedStages('warn')).toEqual(['redis.blpop.invalid_value']);
  });

  test('without a parser the JSON value is returned as before', async () => {
    const { client, command } = createClientWithFakes();
    command.queued.push(JSON.stringify({ anything: 1 }));

    expect(await client.blockingPopJson('q', 1)).toEqual({ anything: 1 });
  });
});

describe('RedisJsonClient.subscribeJson', () => {
  test('a non-JSON or wrong-shape message is logged and skipped; the next valid one arrives', async () => {
    const { client, subscriber, loggedStages } = createClientWithFakes();
    const received: string[] = [];
    await client.subscribeJson<Job>(
      'plans:events',
      (job) => void received.push(job.jobId),
      parseJob
    );

    expect(() => subscriber.deliver('not json')).not.toThrow();
    expect(() => subscriber.deliver(JSON.stringify({ jobId: 7 }))).not.toThrow();
    subscriber.deliver(JSON.stringify({ jobId: 'job-3' }));

    expect(received).toEqual(['job-3']);
    expect(loggedStages('warn')).toEqual([
      'redis.subscribe.invalid_message',
      'redis.subscribe.invalid_message',
    ]);
  });

  test('a non-JSON message is skipped even without a parser', async () => {
    const { client, subscriber } = createClientWithFakes();
    const received: unknown[] = [];
    await client.subscribeJson('plans:events', (value) => void received.push(value));

    expect(() => subscriber.deliver('{broken')).not.toThrow();
    subscriber.deliver('{"ok":true}');

    expect(received).toEqual([{ ok: true }]);
  });

  test('a listener that throws or rejects is logged, never thrown into the handler', async () => {
    const { client, subscriber, loggedStages } = createClientWithFakes();
    let calls = 0;
    await client.subscribeJson<Job>(
      'plans:events',
      (job) => {
        calls += 1;
        if (job.jobId === 'sync') throw new Error('sync failure');
        return Promise.reject(new Error('async failure'));
      },
      parseJob
    );

    expect(() => subscriber.deliver(JSON.stringify({ jobId: 'sync' }))).not.toThrow();
    expect(() => subscriber.deliver(JSON.stringify({ jobId: 'async' }))).not.toThrow();
    await letPendingWorkFinish();

    expect(calls).toBe(2);
    expect(loggedStages('error')).toEqual([
      'redis.subscribe.listener_failed',
      'redis.subscribe.listener_failed',
    ]);
  });
});
