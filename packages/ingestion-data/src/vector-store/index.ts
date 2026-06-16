/** Vector-store surface: Qdrant client, collection naming, and upserts. */
export { getQdrantClient, collectionNameForCategory } from './qdrant-client';
export { ensureCollection, storeEmbeddedChunks } from './collections';
