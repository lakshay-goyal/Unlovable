/** Vector-store surface: Qdrant client, collection naming, and upserts. */
export { getQdrantClient, getQdrantCollectionNameForCategory } from './qdrant-client';
export {
  ensureQdrantCollectionExists,
  upsertEmbeddedChunksIntoQdrant,
} from './qdrant-collection-writer';
