/**
 * Application-level constants (tech stacks, build modes, storage keys)
 */
import type { TechStack, PlanMode } from '@repo/types';

// Tech stacks
export const techStacks = ['nextjs', 'reactjs', 'react-native'] as const;

// Build modes
export const buildModes = ['plan', 'build'] as const;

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

export const defaultLandingDraft = {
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

export function isBuildMode(value: unknown): value is PlanMode {
  return typeof value === 'string' && buildModes.includes(value as PlanMode);
}

export function normalizeLandingDraft(value: unknown) {
  if (!value || typeof value !== 'object') {
    return defaultLandingDraft;
  }

  const draft = value as Partial<Record<keyof typeof defaultLandingDraft, unknown>>;

  return {
    prompt: typeof draft.prompt === 'string' ? draft.prompt : '',
    techStack: isTechStack(draft.techStack)
      ? draft.techStack
      : defaultLandingDraft.techStack,
    mode: isBuildMode(draft.mode) ? draft.mode : defaultLandingDraft.mode,
  };
}
