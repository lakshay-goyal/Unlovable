import {
  getQdrantCollectionNameForCategory,
  createTextEmbeddings,
  getQdrantClient,
} from '@repo/component-library-indexer';
import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import {
  COMPONENT_CONTENT_MAX_CHARS,
  DOCUMENT_CHUNK_SCROLL_LIMIT,
  QDRANT_COLLECTION_PREFIX,
  RETRIEVAL_CANDIDATE_LIMIT,
} from '@repo/utils/config/plan-design';

import { rankComponentCandidatesByRelevanceAndImpact } from './component-relevance-ranking';

import type { RetrievedComponent } from '@repo/shared-types';
import type {
  ComponentRetrievalDependencies,
  ComponentSearchHit,
  ComponentVectorStore,
} from '@repo/shared-types/plan-generation-worker/features/plans/design-plan-generation/component-library-retrieval';
import type { RankingCandidate } from '@repo/shared-types/plan-generation-worker/features/plans/design-plan-generation/component-relevance-ranking';

/** Payload field that names a component type; grouped search returns the best chunk per value. */
const COMPONENT_TYPE_FIELD = 'subcategory';

/** Production clients: OpenRouter embeddings and the shared Qdrant client. */
function productionDependencies(): ComponentRetrievalDependencies {
  return { createEmbeddings: createTextEmbeddings, vectorStore: getQdrantClient() };
}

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
async function fetchDocumentContent(
  vectorStore: ComponentVectorStore,
  category: string,
  source: string
): Promise<string> {
  if (!source) {
    return '';
  }

  try {
    const result = await vectorStore.scroll(getQdrantCollectionNameForCategory(category), {
      filter: { must: [{ key: 'source', match: { value: source } }] },
      limit: DOCUMENT_CHUNK_SCROLL_LIMIT,
      with_payload: true,
      with_vector: false,
    });

    const chunks = result.points.map((point) => {
      const payload = point.payload ?? {};
      return {
        chunkIndex: payloadNumber(payload, 'chunkIndex'),
        content: payloadString(payload, 'content'),
      };
    });

    return mergeChunkContents(chunks);
  } catch (error) {
    logGenerationPipelineEvent('warn', 'design.retrieval.document_fetch_failed', {
      source,
      error: error instanceof Error ? error.message : 'unknown',
    });
    return '';
  }
}

/** Discover every ingested component collection by the shared name prefix. */
async function listComponentCollections(vectorStore: ComponentVectorStore): Promise<string[]> {
  const { collections } = await vectorStore.getCollections();

  return collections
    .map((collection) => collection.name)
    .filter((name) => name.startsWith(QDRANT_COLLECTION_PREFIX));
}

/** Map one vector-search hit to a ranking candidate. */
function toRankingCandidate(hit: ComponentSearchHit): RankingCandidate {
  const payload = hit.payload ?? {};
  const subcategory = payloadString(payload, COMPONENT_TYPE_FIELD);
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
}

/**
 * Cosine-search one collection for the best chunk of each component type. A plain top-N chunk
 * search lets a few long documents (one type) fill every slot and hide the other types, so the
 * search is grouped by component type. When grouping fails or returns nothing (an older Qdrant,
 * or a collection without the payload index), a plain search is used instead.
 */
async function searchCollection(
  vectorStore: ComponentVectorStore,
  name: string,
  vector: number[]
): Promise<RankingCandidate[]> {
  try {
    const { groups } = await vectorStore.searchPointGroups(name, {
      vector,
      group_by: COMPONENT_TYPE_FIELD,
      group_size: 1,
      limit: RETRIEVAL_CANDIDATE_LIMIT,
      with_payload: true,
    });
    const hits = groups.flatMap((group) => group.hits);

    if (hits.length) {
      return hits.map(toRankingCandidate);
    }
  } catch (error) {
    logGenerationPipelineEvent('warn', 'design.retrieval.grouped_search_failed', {
      collection: name,
      error: error instanceof Error ? error.message : 'unknown',
    });
  }

  const hits = await vectorStore.search(name, {
    vector,
    limit: RETRIEVAL_CANDIDATE_LIMIT,
    with_payload: true,
  });

  return hits.map(toRankingCandidate);
}

/**
 * Embed the enhanced prompt, run a cosine search across every component
 * collection, and return the anchor-ranked component set. Coverage scales with
 * the request: a full landing page surfaces many component types, a single
 * component request surfaces few (the anchor gate drops weak matches).
 */
export async function retrieveRankedComponents(
  enhancedPrompt: string,
  dependencies: ComponentRetrievalDependencies = productionDependencies()
): Promise<RetrievedComponent[]> {
  const { createEmbeddings, vectorStore } = dependencies;
  const [vector] = await createEmbeddings([enhancedPrompt]);

  if (!vector) {
    logGenerationPipelineEvent('warn', 'design.retrieval.no_embedding', {});
    return [];
  }

  const collections = await listComponentCollections(vectorStore);

  if (!collections.length) {
    logGenerationPipelineEvent('warn', 'design.retrieval.no_collections', {
      prefix: QDRANT_COLLECTION_PREFIX,
    });
    return [];
  }

  const candidateBatches = await Promise.all(
    collections.map((name) => searchCollection(vectorStore, name, vector))
  );
  const candidates = candidateBatches.flat();

  logGenerationPipelineEvent('info', 'design.retrieval.candidates', {
    collections: collections.length,
    candidates: candidates.length,
  });

  const ranked = rankComponentCandidatesByRelevanceAndImpact(candidates);

  // Enrich each ranked anchor with its full source document so the design pass
  // works from real component code, not a truncated chunk.
  const enriched = await Promise.all(
    ranked.map(async (component) => {
      const content = await fetchDocumentContent(vectorStore, component.category, component.source);
      return content ? { ...component, content } : component;
    })
  );

  logGenerationPipelineEvent('info', 'design.retrieval.documents', {
    components: enriched.length,
    withFullContent: enriched.filter(
      (component) => component.content.length > component.excerpt.length
    ).length,
  });

  return enriched;
}
