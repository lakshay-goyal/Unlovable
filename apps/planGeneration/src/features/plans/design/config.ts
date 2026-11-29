/**
 * Environment-derived configuration for the design pipeline: vector retrieval,
 * anchor ranking, and design.md generation. Every `process.env` read lives here
 * so the runtime contract is explicit; values are zod-validated at import, so a
 * bad value fails at boot naming the variable.
 */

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

const designConfig = parseDesignConfig(process.env);

/**
 * Prefix shared with the ingestion pipeline. Every component collection is named
 * `<prefix><category>` (e.g. `unlovable_components`), so retrieval discovers the
 * relevant collections by this prefix.
 */
export const QDRANT_COLLECTION_PREFIX = designConfig.QDRANT_COLLECTION_PREFIX;

/** Chunks pulled per collection before the anchor pass dedupes them by type. */
export const RETRIEVAL_CANDIDATE_LIMIT = designConfig.PLAN_RETRIEVAL_CANDIDATES;

/** Hard ceiling on distinct components carried into a single plan. */
export const MAX_PLAN_COMPONENTS = designConfig.PLAN_MAX_COMPONENTS;

/**
 * Anchor gate: components scoring below `anchorScore * floor` are dropped. The
 * top-scoring component is the anchor; everything is ranked relative to it, so a
 * single-component request keeps few items while a landing page keeps many.
 */
export const ANCHOR_RELATIVE_FLOOR = designConfig.PLAN_ANCHOR_FLOOR;

/** Max characters of an anchor chunk excerpt used to brief the design model. */
export const COMPONENT_EXCERPT_CHARS = designConfig.PLAN_COMPONENT_EXCERPT_CHARS;

/**
 * Max chunks pulled when reassembling a component's full source document. The
 * largest corpus docs are a few dozen chunks; this ceiling guards a runaway
 * scroll while comfortably covering a whole component page.
 */
export const DOCUMENT_CHUNK_SCROLL_LIMIT = designConfig.PLAN_DOCUMENT_CHUNK_LIMIT;

/**
 * Safety cap on a single reassembled component document handed to the design
 * model. The full markdown page (real component code) is passed so the model can
 * emit ready-to-paste code; this only trims pathologically large docs.
 */
export const COMPONENT_CONTENT_MAX_CHARS = designConfig.PLAN_COMPONENT_CONTENT_CHARS;

/** OpenRouter model override for the design pass. */
export const DESIGN_MODEL = designConfig.OPENROUTER_DESIGN_MODEL;

/**
 * Token budget for the long-format design.md. Large because the document now
 * embeds the actual component code for every retrieved component, not commands.
 */
export const DESIGN_MAX_TOKENS = designConfig.PLAN_DESIGN_MAX_TOKENS;

/** Temperature for the design pass — grounded but allowed some creativity. */
export const DESIGN_TEMPERATURE = designConfig.PLAN_DESIGN_TEMPERATURE;
