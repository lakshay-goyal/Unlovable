import { createRedisIncrementWindowCounter } from 'backend/src/modules/limits/services/fixed-window-rate-limiter.service.ts';
import { describe, expect, test } from 'bun:test';

import type { RedisCommandClient } from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

// In-memory stand-in for the Redis commands the counter sends: INCR, EXPIRE and TTL.
function createFakeRedis() {
  const counts = new Map<string, number>();
  const ttlSeconds = new Map<string, number>();
  let failNextExpire = false;
  let clientsCreated = 0;

  function createClient(): RedisCommandClient {
    clientsCreated += 1;
    return {
      async send(command, args) {
        const key = args[0] ?? '';
        if (command === 'INCR') {
          const count = (counts.get(key) ?? 0) + 1;
          counts.set(key, count);
          return count;
        }
        if (command === 'EXPIRE') {
          if (failNextExpire) {
            failNextExpire = false;
            throw new Error('read ECONNRESET');
          }
          ttlSeconds.set(key, Number(args[1]));
          return 1;
        }
        if (command === 'TTL') {
          if (!counts.has(key)) return -2;
          return ttlSeconds.get(key) ?? -1;
        }
        throw new Error(`unexpected command ${command}`);
      },
      close() {},
    };
  }

  return {
    createClient,
    ttlSeconds,
    get clientsCreated() {
      return clientsCreated;
    },
    failNextExpire() {
      failNextExpire = true;
    },
  };
}

const counterKey = 'ratelimit:plans.create:user:u1:1767268800';

describe('createRedisIncrementWindowCounter', () => {
  test('a new window key gets a TTL of the window plus 5 seconds', async () => {
    const redis = createFakeRedis();
    const increment = createRedisIncrementWindowCounter('redis://unused', redis.createClient);

    expect(await increment({ counterKey, windowSeconds: 60 })).toBe(1);
    expect(redis.ttlSeconds.get(counterKey)).toBe(65);
  });

  // F1 / Q5: EXPIRE lost after INCR returned 1 must be repaired by the next request.
  test('a key left without a TTL by a dropped EXPIRE gets one on the next request in the window', async () => {
    const redis = createFakeRedis();
    const increment = createRedisIncrementWindowCounter('redis://unused', redis.createClient);

    redis.failNextExpire();
    await expect(increment({ counterKey, windowSeconds: 60 })).rejects.toThrow('ECONNRESET');
    expect(redis.ttlSeconds.has(counterKey)).toBe(false);

    expect(await increment({ counterKey, windowSeconds: 60 })).toBe(2);
    expect(redis.ttlSeconds.get(counterKey)).toBe(65);
    // The broken client was dropped and a fresh one used for the second request.
    expect(redis.clientsCreated).toBe(2);
  });

  test('a key that already has a TTL keeps it on later requests', async () => {
    const redis = createFakeRedis();
    const increment = createRedisIncrementWindowCounter('redis://unused', redis.createClient);

    await increment({ counterKey, windowSeconds: 60 });
    redis.ttlSeconds.set(counterKey, 40);

    expect(await increment({ counterKey, windowSeconds: 60 })).toBe(2);
    expect(redis.ttlSeconds.get(counterKey)).toBe(40);
  });
});
