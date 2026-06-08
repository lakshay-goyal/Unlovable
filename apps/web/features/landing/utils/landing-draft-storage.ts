import { defaultPromptDraft, landingDraftStorageKey, normalizeLandingDraft } from '@repo/config';

import type { LandingDraft } from '@repo/types';

export function readStoredLandingDraft(): LandingDraft {
  const rawDraft = window.localStorage.getItem(landingDraftStorageKey);

  if (!rawDraft) {
    return defaultPromptDraft;
  }

  try {
    return normalizeLandingDraft(JSON.parse(rawDraft));
  } catch {
    return defaultPromptDraft;
  }
}

export function writeStoredLandingDraft(draft: LandingDraft): void {
  window.localStorage.setItem(landingDraftStorageKey, JSON.stringify(draft));
}

export function clearStoredLandingDraft(): void {
  window.localStorage.removeItem(landingDraftStorageKey);
}
