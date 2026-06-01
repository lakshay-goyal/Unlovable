import {
  defaultLandingDraft,
  landingDraftStorageKey,
  normalizeLandingDraft,
  type LandingDraft,
} from "../types/landing-draft";

export function readStoredLandingDraft(): LandingDraft {
  const rawDraft = window.localStorage.getItem(landingDraftStorageKey);

  if (!rawDraft) {
    return defaultLandingDraft;
  }

  try {
    return normalizeLandingDraft(JSON.parse(rawDraft));
  } catch {
    return defaultLandingDraft;
  }
}

export function writeStoredLandingDraft(draft: LandingDraft) {
  window.localStorage.setItem(landingDraftStorageKey, JSON.stringify(draft));
}

export function clearStoredLandingDraft() {
  window.localStorage.removeItem(landingDraftStorageKey);
}
