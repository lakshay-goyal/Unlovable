import { buildRateLimitKey } from '@repo/config/constants';
import {
  type Clock,
  createRedisCommandClient,
  type PipelineLogger,
  type RedisCommandClient,
} from '@repo/pipeline-runtime';

import type { RateLimitRuleName } from '../middleware/rate-limit.middleware';
import { RATE_LIMIT_RULES } from '../rate-limit-rules';

/** Adds one to the counter for this window and returns the new count. */
export type IncrementWindowCounter = (input: {
  counterKey: string;
  windowSeconds: number;
}) => Promise<number>;

export type RateLimitDecision =
  | { outcome: 'allowed'; currentCount: number }
  | { outcome: 'blocked'; currentCount: number; retryAfterSeconds: number }
  | { outcome: 'skipped_because_redis_is_unavailable' };

export class FixedWindowRateLimiter {
  private readonly incrementWindowCounter: IncrementWindowCounter;
  private readonly clock: Clock;
  private readonly log: PipelineLogger;

  constructor(dependencies: {
    incrementWindowCounter: IncrementWindowCounter;
    clock: Clock;
    log: PipelineLogger;
  }) {
    this.incrementWindowCounter = dependencies.incrementWindowCounter;
    this.clock = dependencies.clock;
    this.log = dependencies.log;
  }

  async checkRequest(input: {
    ruleName: RateLimitRuleName;
    subject: string;
  }): Promise<RateLimitDecision> {
    const rule = RATE_LIMIT_RULES[input.ruleName];

    // Windows start on whole multiples of windowSeconds. Example: at 12:00:59 with a 60 s
    // window, nowSeconds % 60 is 59, so the window started at 12:00:00 and ends in 1 s.
    // Every request inside that minute shares one counter key.
    const nowSeconds = Math.floor(this.clock.now().getTime() / 1000);
    const windowStartSeconds = nowSeconds - (nowSeconds % rule.windowSeconds);
    const counterKey = buildRateLimitKey(input.ruleName, input.subject, windowStartSeconds);

    let count: number;
    try {
      count = await this.incrementWindowCounter({ counterKey, windowSeconds: rule.windowSeconds });
    } catch (error) {
      this.log('warn', 'backend.ratelimit.redis_unavailable', {
        ruleName: input.ruleName,
        error: error instanceof Error ? error.message : String(error),
      });
      return { outcome: 'skipped_because_redis_is_unavailable' };
    }

    // Fail open on purpose: if Redis is down the queues are down too and the request fails at
    // enqueue with a clear 503. Blocking here would turn a Redis blip into a full outage.
    if (!Number.isFinite(count)) {
      this.log('warn', 'backend.ratelimit.redis_unavailable', {
        ruleName: input.ruleName,
        error: 'counter reply was not a number',
      });
      return { outcome: 'skipped_because_redis_is_unavailable' };
    }

    if (count <= rule.maximumRequests) {
      return { outcome: 'allowed', currentCount: count };
    }

    const retryAfterSeconds = Math.max(1, windowStartSeconds + rule.windowSeconds - nowSeconds);
    this.log('warn', 'backend.ratelimit.blocked', { ruleName: input.ruleName, count });
    return { outcome: 'blocked', currentCount: count, retryAfterSeconds };
  }
}

/**
 * Production counter: Redis INCR, then make sure the key has a TTL (spec 14 Q5).
 * EXPIRE is sent when the key is new, and also when TTL reports -1: that repairs a key whose
 * first EXPIRE was lost to a dropped connection, which would otherwise never expire because
 * window-keyed names are never reused.
 * Tests pass createCommandClient; production leaves it out.
 */
export function createRedisIncrementWindowCounter(
  redisUrl: string,
  createCommandClient: () => RedisCommandClient = () => createRedisCommandClient(redisUrl)
): IncrementWindowCounter {
  let client: RedisCommandClient | null = null;

  return async ({ counterKey, windowSeconds }) => {
    if (client === null) {
      client = createCommandClient();
    }
    const activeClient = client;
    try {
      const count = Number(await activeClient.send('INCR', [counterKey]));
      // 5 s of slack so the key never expires before its window ends.
      const expireArgs = [counterKey, String(windowSeconds + 5)];
      if (count === 1) {
        await activeClient.send('EXPIRE', expireArgs);
      } else if (Number(await activeClient.send('TTL', [counterKey])) === -1) {
        await activeClient.send('EXPIRE', expireArgs);
      }
      return count;
    } catch (error) {
      // Forget the broken client so the next request reconnects.
      client = null;
      try {
        activeClient.close();
      } catch {
        // Closing a broken connection may throw too; the original error matters more.
      }
      throw error;
    }
  };
}
