import { describe, expect, test } from 'bun:test';

import { RedisCommandLockProvider } from '@repo/durable-job-runtime/src/redis/redis-lock.ts';

import { FakeRedisCommandClient } from '../__tests__/fake-redis-command-client';
import { FakeClock } from '../testing/fake-clock';

const lockKey = 'lock:preview:project-1';

function buildLocks() {
  const clock = new FakeClock(new Date('2026-11-28T10:00:00.000Z'));
  const redis = new FakeRedisCommandClient(clock);
  const locks = new RedisCommandLockProvider({
    redisUrl: 'redis://unused-in-unit-tests',
    createCommandClient: () => redis.newConnection(),
  });
  return { clock, redis, locks };
}

describe('RedisCommandLockProvider', () => {
  // TP21 (R17)
  test('TP21 a free lock is acquired and a held lock returns null', async () => {
    const { redis, locks } = buildLocks();

    const handle = await locks.acquireLock({ lockKey, ttlMs: 5_000 });
    const second = await locks.acquireLock({ lockKey, ttlMs: 5_000 });

    expect(handle).not.toBeNull();
    expect(handle!.lockKey).toBe(lockKey);
    expect(handle!.token.length).toBeGreaterThan(0);
    expect(redis.readString(lockKey)).toBe(handle!.token);
    expect(second).toBeNull();
  });

  // TP21 (R17, R18) — the owner can release and the lock becomes free again.
  test('TP21 releasing an owned lock frees it for the next holder', async () => {
    const { redis, locks } = buildLocks();
    const handle = await locks.acquireLock({ lockKey, ttlMs: 5_000 });

    await handle!.release();

    expect(redis.readString(lockKey)).toBeNull();
    expect(await locks.acquireLock({ lockKey, ttlMs: 5_000 })).not.toBeNull();
  });

  // TP21 (R17) — the lock ends by itself after its TTL.
  test('TP21 a lock expires after its ttl', async () => {
    const { clock, locks } = buildLocks();
    await locks.acquireLock({ lockKey, ttlMs: 5_000 });

    clock.advanceByMilliseconds(4_999);
    expect(await locks.acquireLock({ lockKey, ttlMs: 5_000 })).toBeNull();
    clock.advanceByMilliseconds(1);
    expect(await locks.acquireLock({ lockKey, ttlMs: 5_000 })).not.toBeNull();
  });

  // TP22 (R18) — the owner can extend.
  test('TP22 the owner extends its lock past the original ttl', async () => {
    const { clock, locks } = buildLocks();
    const handle = await locks.acquireLock({ lockKey, ttlMs: 5_000 });

    clock.advanceByMilliseconds(4_000);
    expect(await handle!.extend(5_000)).toBe(true);
    clock.advanceByMilliseconds(4_000);

    expect(await locks.acquireLock({ lockKey, ttlMs: 5_000 })).toBeNull();
  });

  // TP22 (R18, E16)
  test('TP22 an expired holder cannot release or extend the lock someone else now holds', async () => {
    const { clock, redis, locks } = buildLocks();
    const holderA = await locks.acquireLock({ lockKey, ttlMs: 1_000 });
    clock.advanceByMilliseconds(1_000);
    const holderB = await locks.acquireLock({ lockKey, ttlMs: 10_000 });
    expect(holderB).not.toBeNull();

    await holderA!.release();
    const extended = await holderA!.extend(60_000);

    expect(extended).toBe(false);
    expect(redis.readString(lockKey)).toBe(holderB!.token);
    clock.advanceByMilliseconds(9_999);
    expect(redis.readString(lockKey)).toBe(holderB!.token);
  });
});
