import type { RateLimitRuleName } from './middleware/rate-limit.middleware';

export type RateLimitRule = { maximumRequests: number; windowSeconds: number };

/** Per-subject limits for each write route. A constant, not env (spec 14 decision). */
export const RATE_LIMIT_RULES: Record<RateLimitRuleName, RateLimitRule> = {
  'plans.create': { maximumRequests: 10, windowSeconds: 60 },
  'plans.approve': { maximumRequests: 10, windowSeconds: 60 },
  'turns.create': { maximumRequests: 6, windowSeconds: 60 },
  'revisions.revert': { maximumRequests: 10, windowSeconds: 60 },
  'preview.ensure': { maximumRequests: 20, windowSeconds: 60 },
  'preview.heartbeat': { maximumRequests: 12, windowSeconds: 60 }, // 2/min normal, room for several tabs
  'codegen.restore': { maximumRequests: 10, windowSeconds: 60 },
};
