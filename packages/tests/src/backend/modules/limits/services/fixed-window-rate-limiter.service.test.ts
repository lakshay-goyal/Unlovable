import { FixedWindowRateLimiter } from 'backend/src/modules/limits/services/fixed-window-rate-limiter.service.ts';
import { describe, expect, test } from 'bun:test';

import { FakeClock } from '../../../../durable-job-runtime/testing';

import type { IncrementWindowCounter } from '@repo/shared-types/backend/modules/limits/services/fixed-window-rate-limiter.service';

// In-memory stand-in for Redis INCR/EXPIRE: one count per counter key.
function createFakeWindowCounter() {
  const counts = new Map<string, number>();
  let nextError: Error | null = null;
  const incrementWindowCounter: IncrementWindowCounter = async ({ counterKey }) => {
    if (nextError) {
      const error = nextError;
      nextError = null;
      throw error;
    }
    const count = (counts.get(counterKey) ?? 0) + 1;
    counts.set(counterKey, count);
    return count;
  };
  return {
    counts,
    incrementWindowCounter,
    failNextIncrementWith(error: Error) {
      nextError = error;
    },
  };
}

// 2026-01-01T12:00:00Z is the start of a 60-second window.
const windowStart = new Date('2026-01-01T12:00:00.000Z');

function createLimiter(clock = new FakeClock(windowStart)) {
  const counter = createFakeWindowCounter();
  const limiter = new FixedWindowRateLimiter({
    incrementWindowCounter: counter.incrementWindowCounter,
    clock,
    log: () => undefined,
  });
  return { limiter, counter, clock };
}

describe('FixedWindowRateLimiter', () => {
  // TP07 (R6, E8)
  test('TP07 six turns.create requests in one window are allowed and the seventh is blocked', async () => {
    const { limiter } = createLimiter();

    const outcomes: string[] = [];
    for (let attempt = 1; attempt <= 7; attempt += 1) {
      const decision = await limiter.checkRequest({ ruleName: 'turns.create', subject: 'user:u1' });
      outcomes.push(decision.outcome);
    }

    expect(outcomes).toEqual([
      'allowed',
      'allowed',
      'allowed',
      'allowed',
      'allowed',
      'allowed',
      'blocked',
    ]);
  });

  // TP08 (R6, E9)
  test('TP08 moving into the next window resets the count', async () => {
    const { limiter, clock } = createLimiter();
    for (let attempt = 1; attempt <= 7; attempt += 1) {
      await limiter.checkRequest({ ruleName: 'turns.create', subject: 'user:u1' });
    }

    clock.advanceByMilliseconds(60_000);
    const decision = await limiter.checkRequest({ ruleName: 'turns.create', subject: 'user:u1' });

    expect(decision).toEqual({ outcome: 'allowed', currentCount: 1 });
  });

  // TP09 (R7, E10)
  test('TP09 retryAfterSeconds is 1 at the last second of the window and 50 at 10 seconds in', async () => {
    const lateClock = new FakeClock(new Date('2026-01-01T12:00:59.000Z'));
    const late = createLimiter(lateClock);
    let lateDecision = await late.limiter.checkRequest({ ruleName: 'turns.create', subject: 'u' });
    for (let attempt = 2; attempt <= 7; attempt += 1) {
      lateDecision = await late.limiter.checkRequest({ ruleName: 'turns.create', subject: 'u' });
    }
    expect(lateDecision).toEqual({ outcome: 'blocked', currentCount: 7, retryAfterSeconds: 1 });

    const earlyClock = new FakeClock(new Date('2026-01-01T12:00:10.000Z'));
    const early = createLimiter(earlyClock);
    let earlyDecision = await early.limiter.checkRequest({
      ruleName: 'turns.create',
      subject: 'u',
    });
    for (let attempt = 2; attempt <= 7; attempt += 1) {
      earlyDecision = await early.limiter.checkRequest({ ruleName: 'turns.create', subject: 'u' });
    }
    expect(earlyDecision).toEqual({ outcome: 'blocked', currentCount: 7, retryAfterSeconds: 50 });
  });

  // TP10 (R8, E12)
  test('TP10 a failing counter skips the limit instead of blocking', async () => {
    const { limiter, counter } = createLimiter();
    counter.failNextIncrementWith(new Error('connect ECONNREFUSED 127.0.0.1:6379'));

    const decision = await limiter.checkRequest({ ruleName: 'plans.create', subject: 'user:u1' });

    expect(decision).toEqual({ outcome: 'skipped_because_redis_is_unavailable' });
  });

  // TP21 (R8) — a reply that is not a number must not block traffic (fail open, like an outage).
  test('TP21 a counter reply that is not a finite number skips the limit', async () => {
    const limiter = new FixedWindowRateLimiter({
      incrementWindowCounter: async () => Number('QUEUED'),
      clock: new FakeClock(windowStart),
      log: () => undefined,
    });

    const decision = await limiter.checkRequest({ ruleName: 'turns.create', subject: 'user:u1' });

    expect(decision).toEqual({ outcome: 'skipped_because_redis_is_unavailable' });
  });
});
