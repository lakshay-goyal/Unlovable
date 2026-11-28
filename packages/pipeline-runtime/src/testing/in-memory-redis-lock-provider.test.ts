import { describe, expect, test } from 'bun:test';

import { FakeClock, InMemoryRedisLockProvider } from '@repo/pipeline-runtime/testing';

const start = new Date('2026-11-28T00:00:00.000Z');

describe('InMemoryRedisLockProvider', () => {
  // TP14 (R7)
  test('TP14 a second holder is refused until the TTL passes on the fake clock', async () => {
    const clock = new FakeClock(start);
    const locks = new InMemoryRedisLockProvider(clock);

    const first = await locks.acquireLock({ lockKey: 'lock:preview:p-1', ttlMs: 1_000 });
    expect(first?.lockKey).toBe('lock:preview:p-1');
    expect(await locks.acquireLock({ lockKey: 'lock:preview:p-1', ttlMs: 1_000 })).toBeNull();

    clock.advanceByMilliseconds(999);
    expect(await locks.acquireLock({ lockKey: 'lock:preview:p-1', ttlMs: 1_000 })).toBeNull();

    clock.advanceByMilliseconds(1);
    const second = await locks.acquireLock({ lockKey: 'lock:preview:p-1', ttlMs: 1_000 });
    expect(second).not.toBeNull();
    expect(second?.token).not.toBe(first?.token);
  });

  test('TP14 release by a stale holder does not free the current holder', async () => {
    const clock = new FakeClock(start);
    const locks = new InMemoryRedisLockProvider(clock);

    const stale = await locks.acquireLock({ lockKey: 'k', ttlMs: 1_000 });
    clock.advanceByMilliseconds(1_000);
    const current = await locks.acquireLock({ lockKey: 'k', ttlMs: 1_000 });
    await stale?.release();

    expect(current).not.toBeNull();
    expect(await locks.acquireLock({ lockKey: 'k', ttlMs: 1_000 })).toBeNull();

    await current?.release();
    expect(await locks.acquireLock({ lockKey: 'k', ttlMs: 1_000 })).not.toBeNull();
  });

  test('TP14 extend keeps the lock past its original TTL', async () => {
    const clock = new FakeClock(start);
    const locks = new InMemoryRedisLockProvider(clock);

    const handle = await locks.acquireLock({ lockKey: 'k', ttlMs: 1_000 });
    clock.advanceByMilliseconds(500);
    expect(await handle?.extend(1_000)).toBe(true);
    clock.advanceByMilliseconds(900);

    expect(await locks.acquireLock({ lockKey: 'k', ttlMs: 1_000 })).toBeNull();
  });

  // TP46 (R7) — edge cases from edge-case-finder
  test('TP46 extend after expiry and takeover returns false and leaves the new holder alone', async () => {
    const clock = new FakeClock(start);
    const locks = new InMemoryRedisLockProvider(clock);

    const stale = await locks.acquireLock({ lockKey: 'k', ttlMs: 1_000 });
    clock.advanceByMilliseconds(1_000);
    const current = await locks.acquireLock({ lockKey: 'k', ttlMs: 1_000 });

    expect(await stale?.extend(60_000)).toBe(false);
    clock.advanceByMilliseconds(1_000);
    expect(await locks.acquireLock({ lockKey: 'k', ttlMs: 1_000 })).not.toBeNull();
    expect(current).not.toBeNull();
  });

  test('TP46 FakeClock reports advanced and set times', () => {
    const clock = new FakeClock(start);

    clock.advanceByMilliseconds(2_500);
    expect(clock.now().toISOString()).toBe('2026-11-28T00:00:02.500Z');
    clock.setNow(new Date('2027-01-01T00:00:00.000Z'));
    expect(clock.now().toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });
});
