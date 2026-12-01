/** One vector-search hit or scrolled point, as the retrieval stage reads it. */
export type ComponentSearchHit = {
  score?: number;
  payload?: Record<string, unknown> | null;
};

/** The slice of the Qdrant client that component retrieval uses; a fake replaces it in tests. */
export type ComponentVectorStore = {
  getCollections(): Promise<{ collections: { name: string }[] }>;
  searchPointGroups(
    collectionName: string,
    request: {
      vector: number[];
      group_by: string;
      group_size: number;
      limit: number;
      with_payload: boolean;
    }
  ): Promise<{ groups: { hits: ComponentSearchHit[] }[] }>;
  search(
    collectionName: string,
    request: { vector: number[]; limit: number; with_payload: boolean }
  ): Promise<ComponentSearchHit[]>;
  scroll(
    collectionName: string,
    request: {
      filter: { must: { key: string; match: { value: string } }[] };
      limit: number;
      with_payload: boolean;
      with_vector: boolean;
    }
  ): Promise<{ points: ComponentSearchHit[] }>;
};

/** Clients the retrieval stage calls; production uses the real embeddings and Qdrant. */
export type ComponentRetrievalDependencies = {
  createEmbeddings: (texts: string[]) => Promise<number[][]>;
  vectorStore: ComponentVectorStore;
};
