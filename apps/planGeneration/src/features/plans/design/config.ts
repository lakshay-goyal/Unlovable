/**
 * Environment-derived configuration for the design pipeline: vector retrieval,
 * anchor ranking, and design.md generation. Every `process.env` read lives here
 * so the runtime contract is explicit.
 */

/**
 * Prefix shared with the ingestion pipeline. Every component collection is named
 * `<prefix><category>` (e.g. `unlovable_components`), so retrieval discovers the
 * relevant collections by this prefix.
 */
export const QDRANT_COLLECTION_PREFIX = process.env.QDRANT_COLLECTION_PREFIX ?? 'unlovable_';

/** Chunks pulled per collection before the anchor pass dedupes them by type. */
export const RETRIEVAL_CANDIDATE_LIMIT = Number(process.env.PLAN_RETRIEVAL_CANDIDATES ?? 64);

/** Hard ceiling on distinct components carried into a single plan. */
export const MAX_PLAN_COMPONENTS = Number(process.env.PLAN_MAX_COMPONENTS ?? 12);

/**
 * Anchor gate: components scoring below `anchorScore * floor` are dropped. The
 * top-scoring component is the anchor; everything is ranked relative to it, so a
 * single-component request keeps few items while a landing page keeps many.
 */
export const ANCHOR_RELATIVE_FLOOR = Number(process.env.PLAN_ANCHOR_FLOOR ?? 0.55);

/** Max characters of an anchor chunk excerpt used to brief the design model. */
export const COMPONENT_EXCERPT_CHARS = Number(process.env.PLAN_COMPONENT_EXCERPT_CHARS ?? 600);

/**
 * Max chunks pulled when reassembling a component's full source document. The
 * largest corpus docs are a few dozen chunks; this ceiling guards a runaway
 * scroll while comfortably covering a whole component page.
 */
export const DOCUMENT_CHUNK_SCROLL_LIMIT = Number(process.env.PLAN_DOCUMENT_CHUNK_LIMIT ?? 256);

/**
 * Safety cap on a single reassembled component document handed to the design
 * model. The full markdown page (real component code) is passed so the model can
 * emit ready-to-paste code; this only trims pathologically large docs.
 */
export const COMPONENT_CONTENT_MAX_CHARS = Number(
  process.env.PLAN_COMPONENT_CONTENT_CHARS ?? 20_000
);

/** Default model for design.md generation. Stronger than the query-intel model. */
export const DEFAULT_DESIGN_MODEL = 'google/gemini-2.5-flash';

/** OpenRouter model override for the design pass. */
export const DESIGN_MODEL = process.env.OPENROUTER_DESIGN_MODEL ?? DEFAULT_DESIGN_MODEL;

/**
 * Token budget for the long-format design.md. Large because the document now
 * embeds the actual component code for every retrieved component, not commands.
 */
export const DESIGN_MAX_TOKENS = Number(process.env.PLAN_DESIGN_MAX_TOKENS ?? 16_000);

/** Temperature for the design pass — grounded but allowed some creativity. */
export const DESIGN_TEMPERATURE = Number(process.env.PLAN_DESIGN_TEMPERATURE ?? 0.4);
