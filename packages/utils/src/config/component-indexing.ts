import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { readNumberEnv } from '@repo/utils/env/numeric-env';

/**
 * Centralized, environment-derived configuration for the data ingestion
 * pipeline. Every `process.env` read lives here so the runtime contract is
 * explicit and defaults are easy to audit.
 */

const moduleDir = dirname(fileURLToPath(import.meta.url));

/** Absolute path to the markdown corpus shipped with this package in `packages/component-library-indexer/data`. */
export const DATA_DIR =
  process.env.INGESTION_DATA_DIR ?? resolve(moduleDir, '../../../component-library-indexer/data');

// ---------------------------------------------------------------------------
// Qdrant vector database
// ---------------------------------------------------------------------------

/** Qdrant REST endpoint. Defaults to the local docker service. */
export const QDRANT_URL = process.env.QDRANT_URL ?? 'http://localhost:6333';

/** Optional API key (required for Qdrant Cloud, unset for local docker). */
export const QDRANT_API_KEY = process.env.QDRANT_API_KEY;

/**
 * Prefix applied to every collection name. Collections are created per
 * top-level data folder, e.g. `data/Components` → `unlovable_components`.
 */
export const QDRANT_COLLECTION_PREFIX = process.env.QDRANT_COLLECTION_PREFIX ?? 'unlovable_';

/** Distance metric for vector search — cosine as requested. */
export const QDRANT_DISTANCE = 'Cosine' as const;

// ---------------------------------------------------------------------------
// Embeddings (Gemini via OpenRouter, OpenAI-compatible endpoint)
// ---------------------------------------------------------------------------

/** OpenAI-compatible embeddings base URL. OpenRouter by default. */
export const EMBEDDINGS_BASE_URL =
  process.env.EMBEDDINGS_BASE_URL ?? 'https://openrouter.ai/api/v1';

/** Embedding model id. Gemini embeddings via OpenRouter by default. */
export const EMBEDDING_MODEL =
  process.env.OPENROUTER_EMBEDDING_MODEL ?? 'google/gemini-embedding-001';

/** API key used for the embeddings endpoint. */
export const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;

/** OpenRouter attribution headers. */
export const OPENROUTER_SITE_NAME = process.env.OPENROUTER_SITE_NAME ?? 'Unlovable';
export const OPENROUTER_SITE_URL = process.env.OPENROUTER_SITE_URL ?? 'https://unlovable.local';

/** Number of chunks embedded per request to the embeddings API. */
export const EMBEDDING_BATCH_SIZE = readNumberEnv(process.env.EMBEDDING_BATCH_SIZE, 32);

// ---------------------------------------------------------------------------
// Chunking (sentence-aware, markdown/code-fence preserving)
// ---------------------------------------------------------------------------

/** Target maximum characters per chunk before a new chunk is started. */
export const CHUNK_MAX_CHARS = readNumberEnv(process.env.CHUNK_MAX_CHARS, 1_200);

/** Sentences carried over between consecutive prose chunks for context overlap. */
export const CHUNK_OVERLAP_SENTENCES = readNumberEnv(process.env.CHUNK_OVERLAP_SENTENCES, 2);

/** Max characters for a single code-block window when a fenced block is oversized. */
export const CHUNK_CODE_WINDOW_CHARS = readNumberEnv(process.env.CHUNK_CODE_WINDOW_CHARS, 1_600);

/** Chunks shorter than this are dropped as noise. */
export const CHUNK_MIN_CHARS = readNumberEnv(process.env.CHUNK_MIN_CHARS, 24);

/** Points sent to Qdrant per upsert request. */
export const QDRANT_UPSERT_BATCH_SIZE = readNumberEnv(process.env.QDRANT_UPSERT_BATCH_SIZE, 64);

/** Throw if embeddings credentials are missing before any network call. */
export function assertEmbeddingsConfigured() {
  if (!OPENROUTER_API_KEY) {
    throw new Error('OPENROUTER_API_KEY is required to generate embeddings.');
  }
}

export const INGESTION_DEBUG = process.env.INGESTION_DEBUG === '1';
