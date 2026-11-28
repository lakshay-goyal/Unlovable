import { create } from 'zustand';

export { buildModeLabels, defaultPromptDraft, techStackLabels } from '@repo/config';
export type { BuildMode, PromptDraft, TechStack } from '@repo/types';
import { defaultPromptDraft } from '@repo/config';
import type { PromptDraftState } from '@repo/types/state-management/prompt-draft-store';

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
