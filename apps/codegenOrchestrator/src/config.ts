/**
 * Orchestrator configuration + shared types.
 *
 * The orchestrator fans Redis codegen events out over WebSocket and runs the
 * maintenance loops (legacy list drain, stale-row reaper, dead-letter monitor).
 * Everything env-driven (port, Redis endpoint, retry cadence), the maintenance
 * constants and the per-socket auth payload shape are defined here.
 */

import {
  CODEGEN_JOBS_STREAM,
  PREVIEW_JOBS_STREAM,
  buildDeadLetterStreamKey,
} from '@repo/config/constants';
import { type CodeGenerationStreamTokenPayload } from '@repo/config/plans';
import { redisJsonClient } from '@repo/config/redis';

/** Auth context attached to each upgraded WebSocket, taken from the stream token. */
export type WebSocketData = Pick<
  CodeGenerationStreamTokenPayload,
  'jobId' | 'codeGenerationId' | 'planId' | 'userId'
>;

export const port = Number(process.env.CODEGEN_ORCHESTRATOR_PORT ?? 3004);
export const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
export const redisRetryMs = Number(process.env.REDIS_RETRY_MS ?? 2_000);
export const createRedisClient = () => redisJsonClient(redisUrl);

// ---------------------------------------------------------------------------
// Maintenance (spec 16): reaper thresholds, dead-letter monitor, legacy drain.
// These are constants on purpose, not env values: they follow the job limits
// set in code (LLM timeouts, continuation count), so they change together.
// ---------------------------------------------------------------------------

/** How often the reaper looks for stuck rows. */
export const CODEGEN_REAPER_INTERVAL_MS = 60_000;

/**
 * Why 45 minutes: one LLM stream may run up to 10 min (LLM_TOTAL_TIMEOUT_MS) and
 * spec 05 allows two continuations, so a healthy create or edit job can last
 * about 30 min before the worker fails it itself. 45 min leaves a safe margin,
 * so the reaper never races a job that is still making progress.
 */
export const STALE_TURN_AFTER_MS = 45 * 60_000;

/** Legacy `code_generation` rows (no turn) use the same 45 min margin as turns. */
export const STALE_LEGACY_CODE_GENERATION_AFTER_MS = 45 * 60_000;

/** Preview creation is install + start + probe (about 5 min); 20 min is generous. */
export const STALE_PREVIEW_CREATION_AFTER_MS = 20 * 60_000;

/** How often the dead-letter streams are counted for `/health`. */
export const DEAD_LETTER_MONITOR_INTERVAL_MS = 5 * 60_000;

/** Dead-letter streams of the jobs this orchestrator's pipeline owns. */
export const WATCHED_DEAD_LETTER_STREAMS = [
  buildDeadLetterStreamKey(CODEGEN_JOBS_STREAM),
  buildDeadLetterStreamKey(PREVIEW_JOBS_STREAM),
];

/** Stops a runaway drain loop if a legacy list keeps refilling. */
export const LEGACY_DRAIN_MAX_ITEMS_PER_LIST = 10_000;

export const STALE_JOB_MESSAGE = 'This request took too long and was stopped. Please try again.';
export const PREVIEW_CREATION_STALE_MESSAGE =
  'The preview took too long to start and was stopped. Open the project again to retry.';
export const LEGACY_QUEUED_REQUEST_MESSAGE =
  'This request was queued before an upgrade. Please approve the plan again.';

/** `workerId` on the legacy `error` events the orchestrator publishes itself. */
export const CODEGEN_REAPER_WORKER_ID = 'codegen-orchestrator-reaper';
