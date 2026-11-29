import {
  createRateLimitMiddlewareFactory,
  createSessionUserIdReader,
  SESSION_LOOKUP_TIMEOUT_MS,
} from 'backend/src/modules/limits/middleware/rate-limit.middleware.ts';
import { FixedWindowRateLimiter } from 'backend/src/modules/limits/services/fixed-window-rate-limiter.service.ts';
import { describe, expect, test } from 'bun:test';

import { FakeClock } from '../../../../durable-job-runtime/testing';

import type { Request, Response } from 'express';

type LogEntry = { level: string; stage: string; fields?: Record<string, unknown> };

const request = { ip: '203.0.113.9' } as Request;

/** Runs one request through the middleware and returns the counter key it was counted under. */
async function counterKeyFor(readSessionUserId: (request: Request) => Promise<string | null>) {
  const keys: string[] = [];
  const rateLimiter = new FixedWindowRateLimiter({
    incrementWindowCounter: async ({ counterKey }) => {
      keys.push(counterKey);
      return 1;
    },
    clock: new FakeClock(new Date('2026-01-01T12:00:10.000Z')),
    log: () => undefined,
  });
  const middleware = createRateLimitMiddlewareFactory({ rateLimiter, readSessionUserId })(
    'plans.create'
  );
  await new Promise<void>((resolve) => {
    void middleware(request, {} as Response, () => resolve());
  });
  return keys[0];
}

describe('createSessionUserIdReader', () => {
  test('the production session lookup cap is 1 second', () => {
    expect(SESSION_LOOKUP_TIMEOUT_MS).toBe(1_000);
  });

  test('a signed-in session is counted by user id', async () => {
    const readSessionUserId = createSessionUserIdReader({
      getAuthSession: async () => ({ user: { id: 'u1' } }),
      timeoutMs: 1_000,
      log: () => undefined,
    });

    expect(await readSessionUserId(request)).toBe('u1');
    expect(await counterKeyFor(readSessionUserId)).toContain(':user:u1:');
  });

  test('a session lookup that never answers is cut off and the request is counted by IP', async () => {
    const logs: LogEntry[] = [];
    const readSessionUserId = createSessionUserIdReader({
      getAuthSession: () => new Promise(() => undefined),
      timeoutMs: 10,
      log: (level, stage, fields) => logs.push({ level, stage, fields }),
    });

    expect(await counterKeyFor(readSessionUserId)).toContain(':ip:203.0.113.9:');
    expect(logs.map((entry) => entry.stage)).toEqual([
      'backend.ratelimit.session_lookup_timed_out',
    ]);
  });

  test('a throwing session lookup answers null and logs the failure', async () => {
    const logs: LogEntry[] = [];
    const readSessionUserId = createSessionUserIdReader({
      getAuthSession: async () => {
        throw new Error('auth database unreachable');
      },
      timeoutMs: 1_000,
      log: (level, stage, fields) => logs.push({ level, stage, fields }),
    });

    expect(await readSessionUserId(request)).toBeNull();
    expect(logs).toEqual([
      {
        level: 'warn',
        stage: 'backend.ratelimit.session_lookup_failed',
        fields: { error: 'auth database unreachable' },
      },
    ]);
  });

  test('an anonymous request answers null', async () => {
    const readSessionUserId = createSessionUserIdReader({
      getAuthSession: async () => null,
      timeoutMs: 1_000,
      log: () => undefined,
    });

    expect(await readSessionUserId(request)).toBeNull();
  });
});
