import { logPlanProcess } from '@repo/config/plans';
import { collectionNameForCategory, embedTexts, getQdrantClient } from '@repo/ingestion-data';
import type { RetrievedComponent } from '@repo/types';

import {
  COMPONENT_CONTENT_MAX_CHARS,
  DOCUMENT_CHUNK_SCROLL_LIMIT,
  QDRANT_COLLECTION_PREFIX,
  RETRIEVAL_CANDIDATE_LIMIT,
} from './config';
import { rankComponents } from './ranking';
import type { RankingCandidate } from '@repo/types/planGeneration/features/plans/design/ranking';

/** Read a string field from a Qdrant payload, falling back when absent. */
function payloadString(payload: Record<string, unknown>, key: string, fallback = ''): string {
  const value = payload[key];
  return typeof value === 'string' ? value : fallback;
}

/** Read a numeric field from a Qdrant payload, falling back when absent. */
function payloadNumber(payload: Record<string, unknown>, key: string, fallback = 0): number {
  const value = payload[key];
  return typeof value === 'number' ? value : fallback;
}

/**
 * Reassemble a document from its ordered chunks. Consecutive prose chunks share
 * an N-sentence overlap from ingestion; this strips the largest line overlap
 * between the running tail and the next chunk so the page reads cleanly.
 */
function mergeChunkContents(chunks: { chunkIndex: number; content: string }[]): string {
  const ordered = [...chunks].sort((a, b) => a.chunkIndex - b.chunkIndex);
  const merged: string[] = [];

  for (const chunk of ordered) {
    const lines = chunk.content.split('\n');
    const maxOverlap = Math.min(merged.length, lines.length, 16);
    let overlap = 0;

    for (let size = maxOverlap; size > 0; size -= 1) {
      const tail = merged.slice(merged.length - size).join('\n');
      const head = lines.slice(0, size).join('\n');

      if (tail === head) {
        overlap = size;
        break;
      }
    }

    merged.push(...lines.slice(overlap));
  }

  const text = merged.join('\n').trim();
  return text.length > COMPONENT_CONTENT_MAX_CHARS
    ? `${text.slice(0, COMPONENT_CONTENT_MAX_CHARS).trimEnd()}…`
    : text;
}

/**
 * Pull every chunk of an anchor's source document and reassemble the full page,
 * so the design pass receives the real component code rather than an excerpt.
 * Returns an empty string on any failure — retrieval degrades to the excerpt.
 */
async function fetchDocumentContent(category: string, source: string): Promise<string> {
  if (!source) {
    return '';
  }

  try {
    const client = getQdrantClient();
    const result = await client.scroll(collectionNameForCategory(category), {
      filter: { must: [{ key: 'source', match: { value: source } }] },
      limit: DOCUMENT_CHUNK_SCROLL_LIMIT,
      with_payload: true,
      with_vector: false,
    });

    const chunks = result.points.map((point) => {
      const payload = (point.payload ?? {}) as Record<string, unknown>;
      return {
        chunkIndex: payloadNumber(payload, 'chunkIndex'),
        content: payloadString(payload, 'content'),
      };
    });

    return mergeChunkContents(chunks);
  } catch (error) {
    logPlanProcess('warn', 'design.retrieval.document_fetch_failed', {
      source,
      error: error instanceof Error ? error.message : 'unknown',
    });
    return '';
  }
}

/** Discover every ingested component collection by the shared name prefix. */
async function listComponentCollections(): Promise<string[]> {
  const client = getQdrantClient();
  const { collections } = await client.getCollections();

  return collections
    .map((collection) => collection.name)
    .filter((name) => name.startsWith(QDRANT_COLLECTION_PREFIX));
}

/** Cosine-search one collection and map hits to ranking candidates. */
async function searchCollection(name: string, vector: number[]): Promise<RankingCandidate[]> {
  const client = getQdrantClient();
  const hits = await client.search(name, {
    vector,
    limit: RETRIEVAL_CANDIDATE_LIMIT,
    with_payload: true,
  });

  return hits.map((hit) => {
    const payload = (hit.payload ?? {}) as Record<string, unknown>;
    const subcategory = payloadString(payload, 'subcategory');
    const title = payloadString(payload, 'title');
    const componentType = subcategory || title || payloadString(payload, 'fileName') || 'Component';

    return {
      componentType,
      category: payloadString(payload, 'category', 'Components'),
      title: title || componentType,
      source: payloadString(payload, 'source'),
      similarity: typeof hit.score === 'number' ? hit.score : 0,
      content: payloadString(payload, 'content'),
    };
  });
}

/**
 * Embed the enhanced prompt, run a cosine search across every component
 * collection, and return the anchor-ranked component set. Coverage scales with
 * the request: a full landing page surfaces many component types, a single
 * component request surfaces few (the anchor gate drops weak matches).
 */
export async function retrieveRankedComponents(
  enhancedPrompt: string
): Promise<RetrievedComponent[]> {
  const [vector] = await embedTexts([enhancedPrompt]);

  if (!vector) {
    logPlanProcess('warn', 'design.retrieval.no_embedding', {});
    return [];
  }

  const collections = await listComponentCollections();

  if (!collections.length) {
    logPlanProcess('warn', 'design.retrieval.no_collections', {
      prefix: QDRANT_COLLECTION_PREFIX,
    });
    return [];
  }

  const candidateBatches = await Promise.all(
    collections.map((name) => searchCollection(name, vector))
  );
  const candidates = candidateBatches.flat();

  logPlanProcess('info', 'design.retrieval.candidates', {
    collections: collections.length,
    candidates: candidates.length,
  });

  const ranked = rankComponents(candidates);

  // Enrich each ranked anchor with its full source document so the design pass
  // works from real component code, not a truncated chunk.
  const enriched = await Promise.all(
    ranked.map(async (component) => {
      const content = await fetchDocumentContent(component.category, component.source);
      return content ? { ...component, content } : component;
    })
  );

  logPlanProcess('info', 'design.retrieval.documents', {
    components: enriched.length,
    withFullContent: enriched.filter(
      (component) => component.content.length > component.excerpt.length
    ).length,
  });

  return enriched;
}
