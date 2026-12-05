import { z } from 'zod';

import { PLAN_PROMPT_MAX_CHARACTERS } from '@repo/utils/constants/generation/app';

/** Default OpenRouter model used for query validation and meaning extraction. */
export const DEFAULT_QUERY_MODEL = 'google/gemini-2.5-flash-lite';

/** Blank values count as unset, so a copied-but-empty `.env` line uses the default. */
function blankAsUnset(value: unknown): unknown {
  return typeof value === 'string' && value.trim() === '' ? undefined : value;
}

function positiveInteger(defaultValue: number) {
  return z.preprocess(blankAsUnset, z.coerce.number().int().min(1).default(defaultValue));
}

function textWithDefault(defaultValue: string) {
  return z.preprocess(blankAsUnset, z.string().default(defaultValue));
}

function urlWithDefault(defaultValue: string) {
  return z.preprocess(blankAsUnset, z.string().url().default(defaultValue));
}

const planEnvironmentSchema = z.object({
  REDIS_URL: urlWithDefault('redis://localhost:6379'),
  REDIS_RETRY_MS: positiveInteger(2_000),
  OPENROUTER_QUERY_MODEL: textWithDefault(DEFAULT_QUERY_MODEL),
  PLAN_QUERY_MAX_CHARACTERS: positiveInteger(PLAN_PROMPT_MAX_CHARACTERS),
  OPENROUTER_SITE_NAME: textWithDefault('Unlovable'),
  OPENROUTER_SITE_URL: urlWithDefault('https://unlovable.local'),
  OPENROUTER_API_KEY: z.preprocess(blankAsUnset, z.string().optional()),
});

/** Reads and validates the plan service environment; throws naming every invalid variable. */
export function parsePlanConfig(environment: Record<string, string | undefined>) {
  const result = planEnvironmentSchema.safeParse(environment);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid planGeneration configuration. ${problems}`);
  }
  return result.data;
}
