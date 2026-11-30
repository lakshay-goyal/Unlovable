#!/usr/bin/env bun
/**
 * CLI entry: run the ingestion pipeline and push all chunks into Qdrant.
 *
 *   bun bin/ingest.ts              # incremental upsert (idempotent)
 *   bun bin/ingest.ts --recreate   # drop + rebuild collections first
 */
/**
 * CLI entry: run the ingestion pipeline and push all chunks into Qdrant.
 *
 *   bun bin/ingest.ts              # incremental upsert (idempotent)
 *   bun bin/ingest.ts --recreate   # drop + rebuild collections first
 */
import { log } from '../src/logging/component-indexing-logger';
import { indexComponentLibraryDocuments } from '../src/pipeline/index-component-library';

async function main() {
  const recreate = process.argv.includes('--recreate');

  const stats = await indexComponentLibraryDocuments({ recreate });

  log.info('cli.complete', {
    documents: stats.documents,
    chunks: stats.chunks,
    vectorSize: stats.vectorSize,
    collections: stats.collections,
    seconds: Math.round(stats.durationMs / 100) / 10,
  });
}

main().catch((error) => {
  log.error('cli.failed', { error: error instanceof Error ? error.message : 'unknown' });
  process.exitCode = 1;
});
