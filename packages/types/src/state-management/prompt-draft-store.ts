import type { PromptDraft, TechStack, BuildMode } from '../index';

export type PromptDraftState = PromptDraft & {
  isSubmitting: boolean;
  errorMessage: string | null;
  setPrompt: (prompt: string) => void;
  setTechStack: (techStack: TechStack) => void;
  setMode: (mode: BuildMode) => void;
  setSubmitting: (isSubmitting: boolean) => void;
  setErrorMessage: (errorMessage: string | null) => void;
  resetDraft: () => void;
};

/** The subset of the Web Storage API the prompt draft persists through. */
export type DraftStorageBackend = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
