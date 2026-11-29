/** One library component handed to the create model: who it is in the plan and its full source. */
export type ComponentLibraryEntry = {
  componentType: string;
  title: string;
  source: string;
  priority: number;
  /** Full markdown source from the vector library (integration notes and component code). */
  content: string;
};

/** The components that fit the prompt budget, and the ones left out because they did not. */
export type ComponentLibrarySelection = {
  included: ComponentLibraryEntry[];
  omittedComponentTypes: string[];
  usedCharacters: number;
};
