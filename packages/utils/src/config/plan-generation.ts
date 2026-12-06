import { DEFAULT_QUERY_MODEL, parsePlanConfig } from '@repo/utils/env/services/plan-generation';

export { DEFAULT_QUERY_MODEL, parsePlanConfig } from '@repo/utils/env/services/plan-generation';
/**
 * Centralized environment-derived configuration for the plan generation service.
 * Keeping every `process.env` read here makes the runtime contract explicit and
 * avoids scattering magic numbers/strings across modules. Every value is
 * zod-validated at import, so a bad value fails at boot naming the variable.
 */

const planConfig = parsePlanConfig(process.env);

/** Redis connection string shared by the worker queue and event publisher. */
export const REDIS_URL = planConfig.REDIS_URL;

/** OpenRouter model override, falling back to {@link DEFAULT_QUERY_MODEL}. */
export const QUERY_MODEL = planConfig.OPENROUTER_QUERY_MODEL;

/** Hard cap on prompt length accepted for query validation. */
export const MAX_QUERY_CHARACTERS = planConfig.PLAN_QUERY_MAX_CHARACTERS;

/** OpenRouter attribution metadata. */
export const OPENROUTER_SITE_NAME = planConfig.OPENROUTER_SITE_NAME;
export const OPENROUTER_SITE_URL = planConfig.OPENROUTER_SITE_URL;

/** API key for OpenRouter. Required at request time, not at import time. */
export const OPENROUTER_API_KEY = planConfig.OPENROUTER_API_KEY;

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

/**
 * Reply budget for validation and meaning extraction. A long prompt (up to 2,000 characters, about
 * 500 tokens) is echoed back as `normalizedQuery`, so the budget sits well above it: a reply cut at
 * the cap ends with `finish_reason: length` and would fail the plan.
 */
export const QUERY_MODEL_MAX_TOKENS = 1_200;

/**
 * Reply budget for the streamed enhanced prompt. The brief is asked for in 180 to 350 words
 * (about 500 tokens); the margin keeps a slightly long brief from being cut off.
 */
export const ENHANCED_PROMPT_MAX_TOKENS = 900;

/** Stored on the plan and sent to the client when the durable queue gives up on a plan job. */
export const DEAD_LETTERED_PLAN_MESSAGE =
  'This plan request failed too many times and was stopped. Please try again.';

/**
 * Messages stored on a failed plan and sent to the client. Raw error text (stack details, provider
 * replies, schema errors) is only logged; the user always sees one of these.
 */
export const PLAN_FAILURE_MESSAGES = {
  generic: "We couldn't finish planning this idea. Please try again in a moment.",
  timeout: 'The AI took too long to respond. Please try again in a moment.',
  cutOff: "The AI's answer was cut short. Please try again, or trim your prompt a little.",
  blocked: 'The AI provider declined to answer this prompt. Try rephrasing it.',
} as const;
