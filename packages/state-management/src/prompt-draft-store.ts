import { create } from "zustand";

export const techStackLabels = {
  nextjs: "Next.js",
  reactjs: "React.js",
  "react-native": "React Native",
} as const;

export const buildModeLabels = {
  plan: "Plan",
  build: "Build",
} as const;

export type TechStack = keyof typeof techStackLabels;
export type BuildMode = keyof typeof buildModeLabels;

export type PromptDraft = {
  prompt: string;
  techStack: TechStack;
  mode: BuildMode;
};

export const defaultPromptDraft: PromptDraft = {
  prompt: "",
  techStack: "reactjs",
  mode: "plan",
};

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
