export type GeneratedPlanSection = {
  title: string;
  items: string[];
};

export type RetrievedComponent = {
  /** Component family, e.g. `HeroSection` (Qdrant subcategory / anchor key). */
  componentType: string;
  /** Top-level corpus category, e.g. `Components`. */
  category: string;
  /** Human title of the best-matching source document. */
  title: string;
  /** Stable corpus source path of the anchor chunk. */
  source: string;
  /** Best raw cosine similarity across this component's chunks (0–1). */
  similarity: number;
  /** Static impact weight applied during anchor ranking. */
  impactWeight: number;
  /** Composite anchor score (`similarity × impactWeight`) used to order. */
  score: number;
  /** 1-based priority position after ranking (1 = highest impact). */
  priority: number;
  /** Best-matching content snippet, used to brief the design-doc model. */
  excerpt: string;
  /**
   * Full source markdown for this component — every chunk of the anchor's source
   * document reassembled in order. Carries the real, ready-to-paste component
   * code into the design pass so the model emits code, not install commands.
   */
  content: string;
};

export type DesignDocument = {
  /** Full `design.md` markdown describing theming, fonts, and components. */
  markdown: string;
  /** Ranked components the design draws on, highest priority first. */
  components: RetrievedComponent[];
};

export type GeneratedPlan = {
  title: string;
  summary: string;
  sections: GeneratedPlanSection[];
  /** Anchor-ranked components pulled from the vector DB for this plan. */
  components?: RetrievedComponent[];
  /** Streamed long-format `design.md` brief, when generated. */
  designMarkdown?: string;
};
