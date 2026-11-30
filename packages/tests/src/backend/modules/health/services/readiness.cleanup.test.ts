import {
  createReadinessChecker,
  createRedisPing,
} from 'backend/src/modules/health/services/readiness.service.ts';
import { describe, expect, test } from 'bun:test';

import type { RedisCommandClient } from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

type LogEntry = { level: string; stage: string; fields?: Record<string, unknown> };

const healthy = async (): Promise<void> => undefined;

describe('readiness cleanup and logging', () => {
  // F4: a hung Redis PING must not leave its connection open after the probe gives up.
  test('a Redis ping that hangs past the timeout closes its connection', async () => {
    let closed = false;
    const hangingClient: RedisCommandClient = {
      send: () => new Promise(() => undefined),
      close: () => {
        closed = true;
      },
    };
    const checkReadiness = createReadinessChecker({
      pingDatabase: healthy,
      pingRedis: createRedisPing(() => hangingClient),
      timeoutMs: 10,
      log: () => undefined,
    });

    expect(await checkReadiness()).toEqual({ database: 'ok', redis: 'down' });
    expect(closed).toBe(true);
  });

  test('a Redis ping that answers closes its connection', async () => {
    let closed = false;
    const client: RedisCommandClient = {
      send: async () => 'PONG',
      close: () => {
        closed = true;
      },
    };
    const checkReadiness = createReadinessChecker({
      pingDatabase: healthy,
      pingRedis: createRedisPing(() => client),
      log: () => undefined,
    });

    expect(await checkReadiness()).toEqual({ database: 'ok', redis: 'ok' });
    expect(closed).toBe(true);
  });

  // F6: the reason a dependency is down is logged.
  test('a failing dependency logs its name and the error message', async () => {
    const logs: LogEntry[] = [];
    const checkReadiness = createReadinessChecker({
      pingDatabase: async () => {
        throw new Error('connect ECONNREFUSED 127.0.0.1:5432');
      },
      pingRedis: healthy,
      log: (level, stage, fields) => logs.push({ level, stage, fields }),
    });

    expect(await checkReadiness()).toEqual({ database: 'down', redis: 'ok' });
    expect(logs).toEqual([
      {
        level: 'warn',
        stage: 'backend.health.dependency_down',
        fields: { dependency: 'database', error: 'connect ECONNREFUSED 127.0.0.1:5432' },
      },
    ]);
  });

  test('a dependency that times out logs a timeout reason', async () => {
    const logs: LogEntry[] = [];
    const checkReadiness = createReadinessChecker({
      pingDatabase: healthy,
      pingRedis: () => new Promise<void>(() => undefined),
      timeoutMs: 10,
      log: (level, stage, fields) => logs.push({ level, stage, fields }),
    });

    await checkReadiness();
    expect(logs).toEqual([
      {
        level: 'warn',
        stage: 'backend.health.dependency_down',
        fields: { dependency: 'redis', error: 'timed out after 10 ms' },
      },
    ]);
  });
});
