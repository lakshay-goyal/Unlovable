import { QDRANT_DISTANCE, QDRANT_UPSERT_BATCH_SIZE } from '../config/component-indexing-config';
import { log } from '../logging/component-indexing-logger';

import { getQdrantCollectionNameForCategory, getQdrantClient } from './qdrant-client';

import type { QdrantClient } from '@qdrant/js-client-rest';
import type { EmbeddedChunk } from '@repo/shared-types/component-library-indexer/component-library-document-types';

/** Payload fields indexed as keywords so chunks are filterable by taxonomy. */
const KEYWORD_PAYLOAD_FIELDS = ['category', 'subcategory', 'source', 'fileName', 'kind'] as const;

async function collectionExists(client: QdrantClient, name: string): Promise<boolean> {
  try {
    const result = await client.collectionExists(name);
    return result.exists;
  } catch {
    const { collections } = await client.getCollections();
    return collections.some((collection) => collection.name === name);
  }
}

/**
 * Ensure a cosine collection exists with the given vector size and keyword
 * payload indexes. When `recreate` is set the collection is dropped first so a
 * full re-ingest starts clean (also handles vector-size changes).
 */
export async function ensureQdrantCollectionExists(
  name: string,
  vectorSize: number,
  recreate: boolean
): Promise<void> {
  const client = getQdrantClient();

  if (recreate && (await collectionExists(client, name))) {
    log.info('qdrant.collection.delete', { name });
    await client.deleteCollection(name);
  }

  if (!(await collectionExists(client, name))) {
    log.info('qdrant.collection.create', { name, vectorSize, distance: QDRANT_DISTANCE });
    await client.createCollection(name, {
      vectors: { size: vectorSize, distance: QDRANT_DISTANCE },
    });
  }

  for (const field of KEYWORD_PAYLOAD_FIELDS) {
    try {
      await client.createPayloadIndex(name, {
        field_name: field,
        field_schema: 'keyword',
      });
    } catch (error) {
      // Index already exists or is being created concurrently — non-fatal.
      log.debug('qdrant.payload_index.skip', {
        name,
        field,
        error: error instanceof Error ? error.message : 'unknown',
      });
    }
  }
}

/** Upsert embedded chunks into `name` in batches, waiting for durability. */
async function upsertChunks(name: string, chunks: EmbeddedChunk[]): Promise<void> {
  const client = getQdrantClient();

  for (let i = 0; i < chunks.length; i += QDRANT_UPSERT_BATCH_SIZE) {
    const batch = chunks.slice(i, i + QDRANT_UPSERT_BATCH_SIZE);

    await client.upsert(name, {
      wait: true,
      points: batch.map((chunk) => ({
        id: chunk.id,
        vector: chunk.vector,
        payload: { content: chunk.content, ...chunk.metadata },
      })),
    });

    log.debug('qdrant.upsert.batch', { name, upserted: batch.length, offset: i });
  }
}

/**
 * Store embedded chunks, grouped into one collection per top-level category.
 * Returns the per-collection point counts.
 */
export async function upsertEmbeddedChunksIntoQdrant(
  chunks: EmbeddedChunk[],
  recreate: boolean
): Promise<Record<string, number>> {
  const byCollection = new Map<string, EmbeddedChunk[]>();

  for (const chunk of chunks) {
    const name = getQdrantCollectionNameForCategory(chunk.metadata.category);
    const bucket = byCollection.get(name);
    if (bucket) {
      bucket.push(chunk);
    } else {
      byCollection.set(name, [chunk]);
    }
  }

  const counts: Record<string, number> = {};

  for (const [name, collectionChunks] of byCollection) {
    const vectorSize = collectionChunks[0]?.vector.length ?? 0;
    if (!vectorSize) {
      continue;
    }

    await ensureQdrantCollectionExists(name, vectorSize, recreate);
    await upsertChunks(name, collectionChunks);

    counts[name] = collectionChunks.length;
    log.info('qdrant.collection.stored', { name, points: collectionChunks.length });
  }

  return counts;
}
