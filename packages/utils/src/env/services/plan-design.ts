import { z } from 'zod';

/** Default model for design.md generation. Stronger than the query-intel model. */
export const DEFAULT_DESIGN_MODEL = 'google/gemini-2.5-flash';

/** Blank values count as unset, so a copied-but-empty `.env` line uses the default. */
function blankAsUnset(value: unknown): unknown {
  return typeof value === 'string' && value.trim() === '' ? undefined : value;
}

function positiveInteger(defaultValue: number) {
  return z.preprocess(blankAsUnset, z.coerce.number().int().min(1).default(defaultValue));
}

const designEnvironmentSchema = z.object({
  QDRANT_COLLECTION_PREFIX: z.preprocess(blankAsUnset, z.string().default('unlovable_')),
  PLAN_RETRIEVAL_CANDIDATES: positiveInteger(64),
  PLAN_MAX_COMPONENTS: positiveInteger(12),
  PLAN_ANCHOR_FLOOR: z.preprocess(blankAsUnset, z.coerce.number().min(0).max(1).default(0.55)),
  PLAN_COMPONENT_EXCERPT_CHARS: positiveInteger(600),
  PLAN_DOCUMENT_CHUNK_LIMIT: positiveInteger(256),
  PLAN_COMPONENT_CONTENT_CHARS: positiveInteger(20_000),
  OPENROUTER_DESIGN_MODEL: z.preprocess(blankAsUnset, z.string().default(DEFAULT_DESIGN_MODEL)),
  PLAN_DESIGN_MAX_TOKENS: positiveInteger(16_000),
  PLAN_DESIGN_TEMPERATURE: z.preprocess(blankAsUnset, z.coerce.number().min(0).max(2).default(0.4)),
  PLAN_DESIGN_TIMEOUT_MS: positiveInteger(300_000),
});

/** Reads and validates the design pipeline environment; throws naming every invalid variable. */
export function parseDesignConfig(environment: Record<string, string | undefined>) {
  const result = designEnvironmentSchema.safeParse(environment);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid planGeneration design configuration. ${problems}`);
  }
  return result.data;
}
