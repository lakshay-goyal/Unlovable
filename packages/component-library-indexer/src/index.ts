/**
 * `@repo/component-library-indexer` — load the markdown corpus, sentence-chunk it, embed
 * with Gemini (via OpenRouter), and store it in Qdrant (cosine), one collection
 * per top-level data folder with keyword payload indexes for easy retrieval.
 */
export { indexComponentLibraryDocuments } from './pipeline/index-component-library';
export { loadComponentLibraryMarkdownDocuments } from './loader/component-markdown-loader';
export {
  splitMarkdownDocumentIntoChunks,
  splitMarkdownDocumentsIntoChunks,
} from './chunking/markdown-document-chunker';
export {
  attachEmbeddingsToDocumentChunks,
  createTextEmbeddings,
} from './embeddings/openrouter-text-embeddings';
export {
  getQdrantClient,
  getQdrantCollectionNameForCategory,
  ensureQdrantCollectionExists,
  upsertEmbeddedChunksIntoQdrant,
} from './vector-store/index';
