import {
  assertEmbeddingsConfigured,
  EMBEDDING_BATCH_SIZE,
  EMBEDDING_MODEL,
  EMBEDDINGS_BASE_URL,
  OPENROUTER_API_KEY,
  OPENROUTER_SITE_NAME,
  OPENROUTER_SITE_URL,
} from '@repo/utils/config/component-indexing';
import { EMBEDDINGS_REQUEST_TIMEOUT_MS } from '@repo/utils/constants/network/timeouts';
import { embeddingResponseSchema } from '@repo/validation-schemas';

import { log } from '../logging/component-indexing-logger';

import type {
  DocumentChunk,
  EmbeddedChunk,
} from '@repo/shared-types/component-library-indexer/component-library-document-types';

function chunkArray<T>(items: T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    batches.push(items.slice(i, i + size));
  }
  return batches;
}

/** Embed a single batch via the OpenAI-compatible `/embeddings` endpoint. */
async function embedBatch(texts: string[]): Promise<number[][]> {
  const response = await fetch(`${EMBEDDINGS_BASE_URL}/embeddings`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${OPENROUTER_API_KEY}`,
      'HTTP-Referer': OPENROUTER_SITE_URL,
      'X-Title': OPENROUTER_SITE_NAME,
    },
    body: JSON.stringify({ model: EMBEDDING_MODEL, input: texts }),
    // A hung provider must not hold the plan job (or the indexer) forever.
    signal: AbortSignal.timeout(EMBEDDINGS_REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(
      `Embeddings request failed (${response.status} ${response.statusText}): ${detail.slice(0, 500)}`
    );
  }

  const parsed = embeddingResponseSchema.parse(await response.json());

  // Re-order defensively by the provider-reported index.
  const ordered = [...parsed.data].sort((a, b) => a.index - b.index);

  if (ordered.length !== texts.length) {
    throw new Error(
      `Embeddings count mismatch: requested ${texts.length}, received ${ordered.length}.`
    );
  }

  return ordered.map((item) => item.embedding);
}

/** Embed arbitrary texts, batching to respect API limits. Preserves input order. */
export async function createTextEmbeddings(texts: string[]): Promise<number[][]> {
  assertEmbeddingsConfigured();

  const vectors: number[][] = [];
  const batches = chunkArray(texts, EMBEDDING_BATCH_SIZE);

  for (const [batchIndex, batch] of batches.entries()) {
    log.debug('embeddings.batch.start', {
      batch: batchIndex + 1,
      batches: batches.length,
      size: batch.length,
    });
    vectors.push(...(await embedBatch(batch)));
  }

  return vectors;
}

/** Attach an embedding vector to each chunk. */
export async function attachEmbeddingsToDocumentChunks(
  chunks: DocumentChunk[]
): Promise<EmbeddedChunk[]> {
  if (!chunks.length) {
    return [];
  }

  log.info('embeddings.start', { chunks: chunks.length, model: EMBEDDING_MODEL });
  const vectors = await createTextEmbeddings(chunks.map((chunk) => chunk.content));

  return chunks.map((chunk, index) => {
    const vector = vectors[index];
    if (!vector) {
      throw new Error(`Missing embedding vector for chunk ${chunk.id}.`);
    }
    return { ...chunk, vector };
  });
}
