import { create } from 'zustand';

export {
  buildModeLabels,
  defaultPromptDraft,
  techStackLabels,
} from '@repo/config';
export type { BuildMode, PromptDraft, TechStack } from '@repo/types';
import { defaultPromptDraft } from '@repo/config';
import type { BuildMode, PromptDraft, TechStack } from '@repo/types';

type PromptDraftState = PromptDraft & {
  isSubmitting: boolean;
  errorMessage: string | null;
  setPrompt: (prompt: string) => void;
  setTechStack: (techStack: TechStack) => void;
  setMode: (mode: BuildMode) => void;
  setSubmitting: (isSubmitting: boolean) => void;
  setErrorMessage: (errorMessage: string | null) => void;
  resetDraft: () => void;
};

export const usePromptDraftStore = create<PromptDraftState>()((set) => ({
  ...defaultPromptDraft,
  isSubmitting: false,
  errorMessage: null,
  setPrompt: (prompt) => set({ prompt }),
  setTechStack: (techStack) => set({ techStack }),
  setMode: (mode) => set({ mode }),
  setSubmitting: (isSubmitting) => set({ isSubmitting }),
  setErrorMessage: (errorMessage) => set({ errorMessage }),
  resetDraft: () => set({ ...defaultPromptDraft, errorMessage: null }),
}));
