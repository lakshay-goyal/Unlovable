import { parseDesignConfig } from '@repo/utils/env/services/plan-design';

export { DEFAULT_DESIGN_MODEL, parseDesignConfig } from '@repo/utils/env/services/plan-design';
/**
 * Environment-derived configuration for the design pipeline: vector retrieval,
 * anchor ranking, and design.md generation. Every `process.env` read lives here
 * so the runtime contract is explicit; values are zod-validated at import, so a
 * bad value fails at boot naming the variable.
 */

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

/**
 * Whole-request timeout for the design pass (connect + full stream). Long, because
 * the document is up to DESIGN_MAX_TOKENS tokens, but bounded so a hung provider
 * cannot hold the plan job forever.
 */
export const DESIGN_TIMEOUT_MS = designConfig.PLAN_DESIGN_TIMEOUT_MS;
