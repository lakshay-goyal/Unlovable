import { describe, expect, test } from 'bun:test';

import {
  createReadinessChecker,
  READINESS_CHECK_TIMEOUT_MS,
} from 'backend/src/modules/health/services/readiness.service.ts';

const healthy = async (): Promise<void> => undefined;

describe('createReadinessChecker', () => {
  test('the production timeout is 2 seconds', () => {
    expect(READINESS_CHECK_TIMEOUT_MS).toBe(2_000);
  });

  test('both dependencies answering reports both ok', async () => {
    const checkReadiness = createReadinessChecker({ pingDatabase: healthy, pingRedis: healthy });

    expect(await checkReadiness()).toEqual({ database: 'ok', redis: 'ok' });
  });

  // TP16 (R10, E16)
  test('TP16 a database check that never resolves is reported down after the timeout', async () => {
    const checkReadiness = createReadinessChecker({
      pingDatabase: () => new Promise<void>(() => undefined),
      pingRedis: healthy,
      timeoutMs: 20,
    });

    const startedAt = Date.now();
    const report = await checkReadiness();

    expect(report).toEqual({ database: 'down', redis: 'ok' });
    expect(Date.now() - startedAt).toBeLessThan(1_000);
  });

  // TP24 (R10) — a ping that rejects at once, or throws before returning a promise, is down too.
  test('TP24 a ping that rejects immediately or throws synchronously is reported down without rejecting', async () => {
    const checkReadiness = createReadinessChecker({
      pingDatabase: () => {
        throw new Error('pool is closed');
      },
      pingRedis: () => Promise.reject(new Error('connect ECONNREFUSED 127.0.0.1:6379')),
      timeoutMs: 20,
    });

    await expect(checkReadiness()).resolves.toEqual({ database: 'down', redis: 'down' });
  });
});
