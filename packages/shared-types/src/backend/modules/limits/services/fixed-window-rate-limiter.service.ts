/** Adds one to the counter for this window and returns the new count. */
export type IncrementWindowCounter = (input: {
  counterKey: string;
  windowSeconds: number;
}) => Promise<number>;

export type RateLimitDecision =
  | { outcome: 'allowed'; currentCount: number }
  | { outcome: 'blocked'; currentCount: number; retryAfterSeconds: number }
  | { outcome: 'skipped_because_redis_is_unavailable' };
