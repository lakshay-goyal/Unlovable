import { QdrantClient } from '@qdrant/js-client-rest';

import {
  QDRANT_API_KEY,
  QDRANT_COLLECTION_PREFIX,
  QDRANT_URL,
} from '@repo/utils/config/component-indexing';

import { normalizeCollectionSegment } from '../identifiers/document-chunk-identifiers';

let client: QdrantClient | null = null;

/** Lazily construct a singleton Qdrant REST client. */
export function getQdrantClient(): QdrantClient {
  if (!client) {
    client = new QdrantClient({ url: QDRANT_URL, apiKey: QDRANT_API_KEY });
  }
  return client;
}

/**
 * Map a top-level data folder to its Qdrant collection name.
 * `Components` → `unlovable_components`.
 */
export function getQdrantCollectionNameForCategory(category: string): string {
  return `${QDRANT_COLLECTION_PREFIX}${normalizeCollectionSegment(category)}`;
}
