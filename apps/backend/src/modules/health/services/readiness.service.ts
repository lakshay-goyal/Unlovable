import { logPlanProcess } from '@repo/config/plans';
import {
  createRedisCommandClient,
  type PipelineLogger,
  type RedisCommandClient,
} from '@repo/pipeline-runtime';
import { sql } from 'drizzle-orm';

import { env } from '../../../config/env';

export type DependencyHealth = 'ok' | 'down';
export type ReadinessReport = {
  database: DependencyHealth;
  redis: DependencyHealth;
};

export const READINESS_CHECK_TIMEOUT_MS = 2_000;

/** A dependency check. The signal aborts when the timer wins, so the check can release what it holds. */
export type DependencyCheck = (signal: AbortSignal) => Promise<void>;

/**
 * Runs one dependency check against a timer. Answers 'ok' when the check finishes first,
 * 'down' when it fails, throws (even synchronously) or is still waiting when the timer fires.
 * Logs the reason for 'down' (message only, never a secret value). Never throws.
 */
async function checkWithTimeout(input: {
  dependency: keyof ReadinessReport;
  check: DependencyCheck;
  timeoutMs: number;
  log: PipelineLogger;
}): Promise<DependencyHealth> {
  const { dependency, check, timeoutMs, log } = input;
  const abortController = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<DependencyHealth>((resolve) => {
    timer = setTimeout(() => {
      abortController.abort();
      log('warn', 'backend.health.dependency_down', {
        dependency,
        error: `timed out after ${timeoutMs} ms`,
      });
      resolve('down');
    }, timeoutMs);
  });
  const checked = Promise.resolve()
    .then(() => check(abortController.signal))
    .then(
      (): DependencyHealth => 'ok',
      (error: unknown): DependencyHealth => {
        if (!abortController.signal.aborted) {
          log('warn', 'backend.health.dependency_down', {
            dependency,
            error: error instanceof Error ? error.message : String(error),
          });
        }
        return 'down';
      }
    );
  try {
    return await Promise.race([checked, timedOut]);
  } finally {
    clearTimeout(timer);
  }
}

export function createReadinessChecker(dependencies: {
  pingDatabase: DependencyCheck;
  pingRedis: DependencyCheck;
  timeoutMs?: number;
  /** Tests pass a recording logger; production leaves it out (logPlanProcess). */
  log?: PipelineLogger;
}): () => Promise<ReadinessReport> {
  const timeoutMs = dependencies.timeoutMs ?? READINESS_CHECK_TIMEOUT_MS;
  const log = dependencies.log ?? logPlanProcess;
  return async () => {
    // The two checks are independent and the probe must answer fast, so they run at the same time.
    const [database, redis] = await Promise.all([
      checkWithTimeout({
        dependency: 'database',
        check: dependencies.pingDatabase,
        timeoutMs,
        log,
      }),
      checkWithTimeout({ dependency: 'redis', check: dependencies.pingRedis, timeoutMs, log }),
    ]);
    return { database, redis };
  };
}

/** Postgres `SELECT 1`. The shared client is loaded on first use so importing this module needs no DATABASE_URL. */
async function pingProductionDatabase(): Promise<void> {
  const { db } = await import('@repo/db');
  await db.execute(sql`select 1`);
}

/**
 * Redis `PING` on a short-lived connection, closed whatever the answer, and also closed when the
 * readiness timer gives up on a hung `PING` so sockets do not pile up while Redis is black-holed.
 */
export function createRedisPing(createClient: () => RedisCommandClient): DependencyCheck {
  return async (signal) => {
    const client = createClient();
    let closed = false;
    const closeOnce = () => {
      if (closed) return;
      closed = true;
      try {
        client.close();
      } catch {
        // A failed close must not hide the ping result.
      }
    };
    signal.addEventListener('abort', closeOnce, { once: true });
    try {
      await client.send('PING', []);
    } finally {
      signal.removeEventListener('abort', closeOnce);
      closeOnce();
    }
  };
}

export const checkBackendReadiness = createReadinessChecker({
  pingDatabase: pingProductionDatabase,
  pingRedis: createRedisPing(() => createRedisCommandClient(env.redisUrl)),
});
