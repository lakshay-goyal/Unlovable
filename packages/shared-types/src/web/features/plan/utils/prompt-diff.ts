/** A run of words that is unchanged, added by the refinement, or dropped from the original prompt. */
export type PromptDiffSegment = {
  kind: 'same' | 'added' | 'removed';
  text: string;
};
