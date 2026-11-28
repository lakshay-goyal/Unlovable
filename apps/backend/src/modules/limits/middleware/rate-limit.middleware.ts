import { logPlanProcess } from '@repo/config/plans';
import { type PipelineLogger, systemClock } from '@repo/pipeline-runtime';
import type { Request, RequestHandler } from 'express';

import { env } from '../../../config/env';
import { TooManyRequestsError } from '../../../errors/api-error';
import {
  createRedisIncrementWindowCounter,
  FixedWindowRateLimiter,
} from '../services/fixed-window-rate-limiter.service';

export type RateLimitRuleName =
  | 'plans.create'
  | 'plans.approve'
  | 'turns.create'
  | 'revisions.revert'
  | 'preview.ensure'
  | 'preview.heartbeat'
  | 'codegen.restore';

// A slow session lookup must not hold the request; past this the request is counted by IP.
export const SESSION_LOOKUP_TIMEOUT_MS = 1_000;

type GetAuthSession = (request: Request) => Promise<unknown>;

/** auth-session is loaded on first use so importing this middleware does not open a database connection. */
async function getProductionAuthSession(request: Request): Promise<unknown> {
  const { getAuthSession } = await import('../../../utils/auth-session');
  return getAuthSession(request);
}

/**
 * Returns a reader for the session user id. It answers null when the request is anonymous,
 * when the lookup fails, or when the lookup takes longer than timeoutMs.
 * Tests pass every dependency; production leaves them out.
 */
export function createSessionUserIdReader(
  dependencies: {
    getAuthSession?: GetAuthSession;
    timeoutMs?: number;
    log?: PipelineLogger;
  } = {}
): (request: Request) => Promise<string | null> {
  const getAuthSession = dependencies.getAuthSession ?? getProductionAuthSession;
  const timeoutMs = dependencies.timeoutMs ?? SESSION_LOOKUP_TIMEOUT_MS;
  const log = dependencies.log ?? logPlanProcess;

  async function readSessionUserIdOrNull(request: Request): Promise<string | null> {
    try {
      const session = (await getAuthSession(request)) as { user?: { id?: string } } | null;
      return session?.user?.id ?? null;
    } catch (error) {
      log('warn', 'backend.ratelimit.session_lookup_failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  return async (request) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<null>((resolve) => {
      timer = setTimeout(() => {
        log('warn', 'backend.ratelimit.session_lookup_timed_out', { timeoutMs });
        resolve(null);
      }, timeoutMs);
    });
    try {
      return await Promise.race([readSessionUserIdOrNull(request), timedOut]);
    } finally {
      clearTimeout(timer);
    }
  };
}

export function createRateLimitMiddlewareFactory(dependencies: {
  rateLimiter: FixedWindowRateLimiter;
  readSessionUserId(request: Request): Promise<string | null>;
}): (ruleName: RateLimitRuleName) => RequestHandler {
  async function readSubject(request: Request): Promise<string> {
    let userId: string | null = null;
    try {
      userId = await dependencies.readSessionUserId(request);
    } catch (error) {
      // A broken session lookup counts the request by IP instead (E13).
      logPlanProcess('warn', 'backend.ratelimit.session_lookup_failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      userId = null;
    }
    if (userId) {
      return `user:${userId}`;
    }
    return `ip:${request.ip ?? 'unknown'}`;
  }

  return (ruleName) => async (request, _response, next) => {
    let decision;
    try {
      const subject = await readSubject(request);
      decision = await dependencies.rateLimiter.checkRequest({ ruleName, subject });
    } catch (error) {
      // Never block traffic because the limiter itself broke.
      logPlanProcess('warn', 'backend.ratelimit.middleware_failed', {
        ruleName,
        error: error instanceof Error ? error.message : String(error),
      });
      next();
      return;
    }

    if (decision.outcome === 'blocked') {
      const seconds = decision.retryAfterSeconds;
      next(
        new TooManyRequestsError(
          `Too many requests. Please wait ${seconds} seconds and try again.`,
          seconds
        )
      );
      return;
    }
    next();
  };
}

export const rateLimitRequests = createRateLimitMiddlewareFactory({
  rateLimiter: new FixedWindowRateLimiter({
    incrementWindowCounter: createRedisIncrementWindowCounter(env.redisUrl),
    clock: systemClock,
    log: logPlanProcess,
  }),
  readSessionUserId: createSessionUserIdReader(),
});
