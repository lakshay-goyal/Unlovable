import { splitMarkdownDocumentsIntoChunks } from '../chunking/markdown-document-chunker';
import { attachEmbeddingsToDocumentChunks } from '../embeddings/openrouter-text-embeddings';
import { loadComponentLibraryMarkdownDocuments } from '../loader/component-markdown-loader';
import { log } from '../logging/component-indexing-logger';
import { upsertEmbeddedChunksIntoQdrant } from '../vector-store/qdrant-collection-writer';

import type { IngestionStats } from '@repo/shared-types/component-library-indexer/component-library-document-types';
import type { IngestOptions } from '@repo/shared-types/component-library-indexer/pipeline/index-component-library';

/**
 * Run the full pipeline: load markdown → sentence-chunk → embed (Gemini via
 * OpenRouter) → upsert into Qdrant (one cosine collection per top-level folder).
 * The plan worker retrieves these examples when building a design. Stable chunk
 * IDs update existing points; recreate drops existing collections before writing.
 */
export async function indexComponentLibraryDocuments(
  options: IngestOptions = {}
): Promise<IngestionStats> {
  const startedAt = Date.now();
  const recreate = options.recreate ?? false;

  const documents = await loadComponentLibraryMarkdownDocuments(options.dataDir);
  if (!documents.length) {
    log.warn('ingest.no_documents', {});
    return { documents: 0, chunks: 0, collections: {}, vectorSize: 0, durationMs: 0 };
  }

  const chunks = splitMarkdownDocumentsIntoChunks(documents);
  log.info('ingest.chunked', { documents: documents.length, chunks: chunks.length });

  const embedded = await attachEmbeddingsToDocumentChunks(chunks);
  const vectorSize = embedded[0]?.vector.length ?? 0;

  const collections = await upsertEmbeddedChunksIntoQdrant(embedded, recreate);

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
