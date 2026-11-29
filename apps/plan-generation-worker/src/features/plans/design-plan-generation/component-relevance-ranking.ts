import {
  ANCHOR_RELATIVE_FLOOR,
  COMPONENT_EXCERPT_CHARS,
  MAX_PLAN_COMPONENTS,
} from '@repo/utils/config/plan-design';

import {
  getComponentStructuralImpactWeight,
  normalizeComponentType,
} from './component-structural-impact';

import type { RetrievedComponent } from '@repo/shared-types';
import type { RankingCandidate } from '@repo/shared-types/plan-generation-worker/features/plans/design-plan-generation/component-relevance-ranking';

function truncate(text: string, max: number): string {
  const trimmed = text.trim();
  return trimmed.length > max ? `${trimmed.slice(0, max).trimEnd()}…` : trimmed;
}

/**
 * Anchor ranking. Collapses raw chunks to one entry per component type (the
 * best-matching chunk is the type's anchor), scores each by
 * `similarity × impactWeight`, sorts by that composite, then gates the tail
 * relative to the top-scoring anchor so only components that meaningfully
 * contribute to the requested outcome survive. Returns components ordered by
 * priority (1 = highest impact).
 */
export function rankComponentCandidatesByRelevanceAndImpact(
  candidates: RankingCandidate[]
): RetrievedComponent[] {
  // 1. Collapse to the best chunk per component type (the anchor chunk).
  const anchorByType = new Map<string, RankingCandidate>();

  for (const candidate of candidates) {
    const key = normalizeComponentType(candidate.componentType);

    if (!key) {
      continue;
    }

    const existing = anchorByType.get(key);

    if (!existing || candidate.similarity > existing.similarity) {
      anchorByType.set(key, candidate);
    }
  }

  // 2. Score each anchor by cosine weighted with its structural impact.
  const scored = [...anchorByType.values()]
    .map((candidate) => {
      const impactWeight = getComponentStructuralImpactWeight(candidate.componentType);

      return {
        componentType: candidate.componentType,
        category: candidate.category,
        title: candidate.title,
        source: candidate.source,
        similarity: candidate.similarity,
        impactWeight,
        score: candidate.similarity * impactWeight,
        excerpt: truncate(candidate.content, COMPONENT_EXCERPT_CHARS),
        // Anchor-chunk fallback; retrieval enriches this with the full document.
        content: candidate.content,
      };
    })
    .sort((a, b) => b.score - a.score);

  if (!scored.length) {
    return [];
  }

  // 3. Gate the tail relative to the anchor, then cap and assign priority.
  const anchorScore = scored[0]?.score ?? 0;
  const floor = anchorScore * ANCHOR_RELATIVE_FLOOR;

  return scored
    .filter((component, index) => index === 0 || component.score >= floor)
    .slice(0, MAX_PLAN_COMPONENTS)
    .map((component, index) => ({ ...component, priority: index + 1 }));
}
