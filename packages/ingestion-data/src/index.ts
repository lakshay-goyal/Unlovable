/**
 * `@repo/ingestion-data` — load the markdown corpus, sentence-chunk it, embed
 * with Gemini (via OpenRouter), and store it in Qdrant (cosine), one collection
 * per top-level data folder with keyword payload indexes for easy retrieval.
 */
export { runIngestion, type IngestOptions } from './pipeline/ingest';
export { loadDataDocuments } from './loader/markdown-loader';
export { chunkDocument, chunkDocuments } from './chunking/sentence-chunker';
export { embedChunks, embedTexts } from './embeddings/gemini-embeddings';
export {
  getQdrantClient,
  collectionNameForCategory,
  ensureCollection,
  storeEmbeddedChunks,
} from './vector-store/index';
export type {
  SourceDocument,
  DocumentChunk,
  EmbeddedChunk,
  ChunkMetadata,
  ChunkKind,
  IngestionStats,
} from './types';
