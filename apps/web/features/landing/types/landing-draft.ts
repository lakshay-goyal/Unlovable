export const landingDraftStorageKey = "unlovable:landing-draft";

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

export type LandingDraft = {
  prompt: string;
  techStack: TechStack;
  mode: BuildMode;
};

export const defaultLandingDraft: LandingDraft = {
  prompt: "",
  techStack: "reactjs",
  mode: "plan",
};

export function isTechStack(value: unknown): value is TechStack {
  return typeof value === "string" && value in techStackLabels;
}

export function isBuildMode(value: unknown): value is BuildMode {
  return typeof value === "string" && value in buildModeLabels;
}

export function normalizeLandingDraft(value: unknown): LandingDraft {
  if (!value || typeof value !== "object") {
    return defaultLandingDraft;
  }

  const draft = value as Partial<Record<keyof LandingDraft, unknown>>;

  return {
    prompt: typeof draft.prompt === "string" ? draft.prompt : "",
    techStack: isTechStack(draft.techStack)
      ? draft.techStack
      : defaultLandingDraft.techStack,
    mode: isBuildMode(draft.mode) ? draft.mode : defaultLandingDraft.mode,
  };
}
