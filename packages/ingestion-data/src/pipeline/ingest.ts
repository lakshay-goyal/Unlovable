import { chunkDocuments } from '../chunking/sentence-chunker';
import { embedChunks } from '../embeddings/gemini-embeddings';
import { loadDataDocuments } from '../loader/markdown-loader';
import type { IngestionStats } from '../types';
import { log } from '../util/logger';
import { storeEmbeddedChunks } from '../vector-store/collections';

export interface IngestOptions {
  /** Drop and recreate collections before upserting. */
  recreate?: boolean;
  /** Override the data directory (defaults to the package corpus). */
  dataDir?: string;
}

/**
 * Run the full pipeline: load markdown → sentence-chunk → embed (Gemini via
 * OpenRouter) → upsert into Qdrant (one cosine collection per top-level folder).
 */
export async function runIngestion(options: IngestOptions = {}): Promise<IngestionStats> {
  const startedAt = Date.now();
  const recreate = options.recreate ?? false;

  const documents = await loadDataDocuments(options.dataDir);
  if (!documents.length) {
    log.warn('ingest.no_documents', {});
    return { documents: 0, chunks: 0, collections: {}, vectorSize: 0, durationMs: 0 };
  }

  const chunks = chunkDocuments(documents);
  log.info('ingest.chunked', { documents: documents.length, chunks: chunks.length });

  const embedded = await embedChunks(chunks);
  const vectorSize = embedded[0]?.vector.length ?? 0;

  const collections = await storeEmbeddedChunks(embedded, recreate);

  const stats: IngestionStats = {
    documents: documents.length,
    chunks: embedded.length,
    collections,
    vectorSize,
    durationMs: Date.now() - startedAt,
  };

  log.info('ingest.done', { ...stats });
  return stats;
}
