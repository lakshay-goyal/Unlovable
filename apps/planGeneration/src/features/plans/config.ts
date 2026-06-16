/**
 * Centralized environment-derived configuration for the plan generation service.
 * Keeping every `process.env` read here makes the runtime contract explicit and
 * avoids scattering magic numbers/strings across modules.
 */

/** Redis connection string shared by the worker queue and event publisher. */
export const REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379';

/** Backoff before reconnecting after a Redis failure, in milliseconds. */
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
