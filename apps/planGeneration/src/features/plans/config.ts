/**
 * Centralized environment-derived configuration for the plan generation service.
 * Keeping every `process.env` read here makes the runtime contract explicit and
 * avoids scattering magic numbers/strings across modules.
 */

/** Redis connection string shared by the worker queue and event publisher. */
export const REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379';

/**
 * Backoff before reconnecting after a Redis failure, in milliseconds. Kept per spec 15 Changes 1
 * ("keep existing ones") and because `.env.PlanGeneration.example` still documents it; T99 removes both.
 */
export const REDIS_RETRY_MS = Number(process.env.REDIS_RETRY_MS ?? 2_000);

/** Default OpenRouter model used for query validation and meaning extraction. */
export const DEFAULT_QUERY_MODEL = 'google/gemini-2.5-flash-lite';

/** OpenRouter model override, falling back to {@link DEFAULT_QUERY_MODEL}. */
export const QUERY_MODEL = process.env.OPENROUTER_QUERY_MODEL ?? DEFAULT_QUERY_MODEL;

/** Hard cap on prompt length accepted for query validation. */
export const MAX_QUERY_CHARACTERS = Number(process.env.PLAN_QUERY_MAX_CHARACTERS ?? 2_000);

/** OpenRouter attribution metadata. */
export const OPENROUTER_SITE_NAME = process.env.OPENROUTER_SITE_NAME ?? 'Unlovable';
export const OPENROUTER_SITE_URL = process.env.OPENROUTER_SITE_URL ?? 'https://unlovable.local';

/** API key for OpenRouter. Required at request time, not at import time. */
export const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;

/** User-facing message returned when a query cannot be turned into a plan. */
export const INVALID_QUERY_MESSAGE =
  "The query is not valid. We can't help generate code or a build plan from the provided query.";

/** Plan jobs read from the durable stream at once per worker process (LLM-bound, short). */
export const PLAN_WORKER_CONCURRENCY = 2;

/** How often a running plan job tells the stream it is still alive. */
export const PLAN_JOB_LEASE_EXTEND_INTERVAL_MS = 30_000;

/** A pending plan job idle this long is reclaimed by another worker. */
export const PLAN_JOB_RECLAIM_IDLE_MS = 120_000;

/** How long one stream read waits for a new plan job before looping. */
export const PLAN_JOB_BLOCK_TIMEOUT_MS = 5_000;

/** Every query-intelligence model call is aborted after this long. */
export const QUERY_MODEL_TIMEOUT_MS = 30_000;

/** Stored on the plan and sent to the client when the durable queue gives up on a plan job. */
export const DEAD_LETTERED_PLAN_MESSAGE =
  'This plan request failed too many times and was stopped. Please try again.';
