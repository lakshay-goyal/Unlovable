import { describe, expect, test } from 'bun:test';

import { createRedisCommandClient } from '@repo/durable-job-runtime/src/redis/redis-command-client.ts';

import { isRedisReachable, testRedisUrl } from '../__tests__/redis-availability';

// Bun's built-in `RedisClient` cannot be replaced from a test (`mock.module('bun')` does not
// reach it) and the spec 00 contract has no seam for a stand-in, so TP01 checks what can be
// observed without one: nothing connects up front, and commands reach a real Redis when it runs.
// See spec 01 open question Q3.

const redisIsReachable = await isRedisReachable();

describe('createRedisCommandClient', () => {
  // TP01 (R1) — connecting is lazy, so building and closing an unused client is safe.
  test('TP01 building a client does not connect, and closing an unused client does not throw', () => {
    const startedAt = Date.now();
    const client = createRedisCommandClient('redis://127.0.0.1:1');

    expect(() => client.close()).not.toThrow();
    expect(Date.now() - startedAt).toBeLessThan(500);
  });

  // TP01 (R1)
  test.skipIf(!redisIsReachable)(
    'TP01 a command is forwarded to Redis and its reply returned (needs Redis)',
    async () => {
      const client = createRedisCommandClient(testRedisUrl);
      const key = `test:redis-command-client:${crypto.randomUUID()}`;
      try {
        expect(await client.send('SET', [key, 'hello', 'PX', '10000'])).toBe('OK');
        expect(await client.send('GET', [key])).toBe('hello');
        await client.send('DEL', [key]);
      } finally {
        client.close();
      }
    }
  );
});
