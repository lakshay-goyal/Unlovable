/** A raw vector-search hit before the anchor pass collapses it by type. */
export type RankingCandidate = {
  componentType: string;
  category: string;
  title: string;
  source: string;
  /** Raw cosine similarity for this chunk (0–1). */
  similarity: number;
  /** Full chunk content; truncated into the excerpt during ranking. */
  content: string;
};
