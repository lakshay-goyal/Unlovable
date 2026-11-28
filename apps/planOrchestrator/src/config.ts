/**
 * Plan orchestrator configuration + shared types.
 *
 * The orchestrator fans Redis plan events out over WebSocket and runs the
 * maintenance loops (legacy list drain, stale-plan reaper, dead-letter monitor).
 * Everything env-driven (port, Redis endpoint, retry cadence), the maintenance
 * constants and the per-socket auth payload shape are defined here.
 */

import { PLAN_JOBS_STREAM, buildDeadLetterStreamKey } from '@repo/config/constants';
import { type PlanStreamTokenPayload } from '@repo/config/plans';
import { redisJsonClient } from '@repo/config/redis';

/** Auth context attached to each upgraded WebSocket, taken from the stream token. */
export type WebSocketData = Pick<PlanStreamTokenPayload, 'jobId' | 'planId' | 'userId'>;

export const port = Number(process.env.PLAN_ORCHESTRATOR_PORT ?? 3003);
export const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
export const redisRetryMs = Number(process.env.REDIS_RETRY_MS ?? 2_000);
export const createRedisClient = () => redisJsonClient(redisUrl);

// ---------------------------------------------------------------------------
// Maintenance (spec 16). Constants on purpose, not env values: they follow the
// job limits set in code (LLM timeouts), so they change together.
// ---------------------------------------------------------------------------

/** How often the reaper looks for stuck plans. */
export const PLAN_REAPER_INTERVAL_MS = 60_000;

/**
 * Why 15 minutes: a plan job makes three short LLM calls with 30 s timeouts
 * (spec 15), so a healthy plan finishes in a few minutes. 15 min is generous
 * and still stops the client from spinning forever after a worker crash.
 */
export const STALE_PLAN_AFTER_MS = 15 * 60_000;

/** How often the dead-letter stream is counted for `/health`. */
export const DEAD_LETTER_MONITOR_INTERVAL_MS = 5 * 60_000;

/** Dead-letter stream of the plan jobs. */
export const WATCHED_DEAD_LETTER_STREAMS = [buildDeadLetterStreamKey(PLAN_JOBS_STREAM)];

/** Stops a runaway drain loop if a legacy list keeps refilling. */
export const LEGACY_DRAIN_MAX_ITEMS_PER_LIST = 10_000;

export const STALE_PLAN_MESSAGE = 'This plan took too long and was stopped. Please try again.';

/** `workerId` on the plan `error` events the reaper publishes itself. */
export const PLAN_REAPER_WORKER_ID = 'plan-orchestrator-reaper';
