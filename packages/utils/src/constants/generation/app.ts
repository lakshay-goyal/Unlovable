/**
 * Application-level constants (tech stacks, build modes, storage keys)
 */

// Tech stacks
export const techStacks = ['nextjs', 'reactjs', 'react-native'] as const;

// Build modes
export const buildModes = ['plan', 'build'] as const;

/**
 * Longest plan prompt, in characters. The API rejects longer prompts with a 400 and the plan
 * worker's query-validation limit (`PLAN_QUERY_MAX_CHARACTERS`) defaults to the same value, so a
 * prompt the API accepts is never failed later by the worker.
 */
export const PLAN_PROMPT_MAX_CHARACTERS = 2_000;

// Tech stack labels for display
export const techStackLabels = {
  nextjs: 'Next.js',
  reactjs: 'React.js',
  'react-native': 'React Native',
} as const;

// Build mode labels for display
export const buildModeLabels = {
  plan: 'Plan',
  build: 'Build',
} as const;

// Default values
export const defaultPromptDraft = {
  prompt: '',
  techStack: 'reactjs' as TechStack,
  mode: 'plan' as PlanMode,
};

const defaultLandingDraft = {
  prompt: '',
  techStack: 'reactjs' as TechStack,
  mode: 'plan' as PlanMode,
};

// Storage keys
export const landingDraftStorageKey = 'unlovable:landing-draft';

// Validation helpers
export function isTechStack(value: unknown): value is TechStack {
  return typeof value === 'string' && techStacks.includes(value as TechStack);
}

function isBuildMode(value: unknown): value is PlanMode {
  return typeof value === 'string' && buildModes.includes(value as PlanMode);
}

export function normalizeLandingDraft(value: unknown) {
  if (!value || typeof value !== 'object') {
    return defaultLandingDraft;
  }

  const draft = value as Partial<Record<keyof typeof defaultLandingDraft, unknown>>;

  return {
    prompt: typeof draft.prompt === 'string' ? draft.prompt : '',
    techStack: isTechStack(draft.techStack) ? draft.techStack : defaultLandingDraft.techStack,
    mode: isBuildMode(draft.mode) ? draft.mode : defaultLandingDraft.mode,
  };
}

export type TechStack = (typeof techStacks)[number];
export type PlanMode = (typeof buildModes)[number];
