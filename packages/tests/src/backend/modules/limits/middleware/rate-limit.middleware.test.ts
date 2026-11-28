import { describe, expect, test } from 'bun:test';
import { FakeClock } from '../../../../pipeline-runtime/testing';
import type { Request, Response } from 'express';

import { TooManyRequestsError } from 'backend/src/errors/api-error.ts';
import { FixedWindowRateLimiter } from 'backend/src/modules/limits/services/fixed-window-rate-limiter.service.ts';
import { createRateLimitMiddlewareFactory } from 'backend/src/modules/limits/middleware/rate-limit.middleware.ts';
import type { IncrementWindowCounter } from '@repo/types/backend/modules/limits/services/fixed-window-rate-limiter.service';

// In-memory stand-in for Redis INCR/EXPIRE: one count per counter key.
function createFakeWindowCounter() {
  const counts = new Map<string, number>();
  let failing = false;
  const incrementWindowCounter: IncrementWindowCounter = async ({ counterKey }) => {
    if (failing) throw new Error('connect ECONNREFUSED 127.0.0.1:6379');
    const count = (counts.get(counterKey) ?? 0) + 1;
    counts.set(counterKey, count);
    return count;
  };
  return {
    counts,
    incrementWindowCounter,
    failEveryIncrement() {
      failing = true;
    },
  };
}

function createMiddleware(readSessionUserId: (request: Request) => Promise<string | null>) {
  const counter = createFakeWindowCounter();
  const rateLimiter = new FixedWindowRateLimiter({
    incrementWindowCounter: counter.incrementWindowCounter,
    clock: new FakeClock(new Date('2026-01-01T12:00:10.000Z')),
    log: () => undefined,
  });
  const rateLimitRequests = createRateLimitMiddlewareFactory({ rateLimiter, readSessionUserId });
  return { counter, rateLimitRequests };
}

/** Runs the middleware once and returns what it passed to `next` (undefined = let through). */
async function runOnce(
  handler: ReturnType<ReturnType<typeof createMiddleware>['rateLimitRequests']>,
  request: Partial<Request>
): Promise<{ nextCalled: boolean; nextArgument: unknown }> {
  let nextCalled = false;
  let nextArgument: unknown;
  await new Promise<void>((resolve) => {
    const result = handler(request as Request, {} as Response, (argument?: unknown) => {
      nextCalled = true;
      nextArgument = argument;
      resolve();
    });
    void Promise.resolve(result).then(() => resolve());
  });
  return { nextCalled, nextArgument };
}

describe('rateLimitRequests middleware', () => {
  // TP11 (R7)
  test('TP11 over the limit, next receives a TooManyRequestsError with the limiter retry time', async () => {
    const { rateLimitRequests } = createMiddleware(async () => 'user-1');
    const handler = rateLimitRequests('turns.create');

    for (let attempt = 1; attempt <= 6; attempt += 1) {
      const allowed = await runOnce(handler, { ip: '10.0.0.1' });
      expect(allowed).toEqual({ nextCalled: true, nextArgument: undefined });
    }
    const blocked = await runOnce(handler, { ip: '10.0.0.1' });

    expect(blocked.nextArgument).toBeInstanceOf(TooManyRequestsError);
    const error = blocked.nextArgument as TooManyRequestsError;
    expect(error.statusCode).toBe(429);
    expect(error.retryAfterSeconds).toBe(50);
    expect(error.message).toBe('Too many requests. Please wait 50 seconds and try again.');
  });

  // TP12 (R6, E11, E13)
  test('TP12 signed-in requests count per user, anonymous and session-error requests count per IP', async () => {
    const sessions: Record<string, string | null | 'throws'> = {
      alice: 'user-alice',
      bob: 'user-bob',
      anonymous: null,
      broken: 'throws',
    };
    const { counter, rateLimitRequests } = createMiddleware(async (request) => {
      const session = sessions[(request.headers as Record<string, string>)['x-who'] ?? ''];
      if (session === 'throws') throw new Error('auth database unavailable');
      return session ?? null;
    });
    const handler = rateLimitRequests('plans.create');

    for (const who of ['alice', 'bob', 'anonymous', 'broken']) {
      await runOnce(handler, { ip: '203.0.113.7', headers: { 'x-who': who } });
    }

    const windowStartSeconds = Date.parse('2026-01-01T12:00:00.000Z') / 1000;
    expect(Object.fromEntries(counter.counts)).toEqual({
      [`ratelimit:plans.create:ip:203.0.113.7:${windowStartSeconds}`]: 2,
      [`ratelimit:plans.create:user:user-alice:${windowStartSeconds}`]: 1,
      [`ratelimit:plans.create:user:user-bob:${windowStartSeconds}`]: 1,
    });
  });

  // TP13 (R8)
  test('TP13 with a failing counter the request passes with no error', async () => {
    const { counter, rateLimitRequests } = createMiddleware(async () => 'user-1');
    counter.failEveryIncrement();
    const handler = rateLimitRequests('preview.heartbeat');

    for (let attempt = 1; attempt <= 20; attempt += 1) {
      expect(await runOnce(handler, { ip: '10.0.0.1' })).toEqual({
        nextCalled: true,
        nextArgument: undefined,
      });
    }
  });

  // TP22 (R6) — an anonymous request with no resolvable IP is counted under ip:unknown.
  test('TP22 an anonymous request without an IP is counted under ip:unknown', async () => {
    const { counter, rateLimitRequests } = createMiddleware(async () => null);

    await runOnce(rateLimitRequests('preview.ensure'), {});

    const windowStartSeconds = Date.parse('2026-01-01T12:00:00.000Z') / 1000;
    expect([...counter.counts.keys()]).toEqual([
      `ratelimit:preview.ensure:ip:unknown:${windowStartSeconds}`,
    ]);
  });
});
