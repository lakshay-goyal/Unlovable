import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import {
  defaultPromptDraft,
  landingDraftStorageKey,
  normalizeLandingDraft,
} from '@repo/service-integrations';

import type { PromptDraft } from '@repo/shared-types';
import type {
  DraftStorageBackend,
  PromptDraftState,
} from '@repo/shared-types/client-state/prompt-draft-store';
import type { PersistStorage, StorageValue } from 'zustand/middleware';

export { buildModeLabels, defaultPromptDraft, techStackLabels } from '@repo/service-integrations';
export type { BuildMode, PromptDraft, TechStack } from '@repo/shared-types';

function getBrowserStorage(): DraftStorageBackend | null {
  try {
    return typeof globalThis.localStorage === 'undefined' ? null : globalThis.localStorage;
  } catch {
    // Access throws when site data is blocked.
    return null;
  }
}

/**
 * Stores the bare draft JSON under `landingDraftStorageKey` (the format the web landing
 * page always wrote, so saved drafts survive). Reads are normalized, so a hand-edited or
 * stale value falls back to defaults. Without a storage backend (React Native, SSR,
 * blocked storage) every call is a no-op and the draft lives in memory only.
 */
export function createPromptDraftStorage(
  getBackend: () => DraftStorageBackend | null = getBrowserStorage
): PersistStorage<PromptDraft> {
  return {
    getItem: (name) => {
      try {
        const raw = getBackend()?.getItem(name);

        if (!raw) {
          return null;
        }

        const parsed: unknown = JSON.parse(raw);
        const draft =
          parsed && typeof parsed === 'object' && 'state' in parsed ? parsed.state : parsed;

        return { state: normalizeLandingDraft(draft), version: 0 };
      } catch {
        return null;
      }
    },
    setItem: (name, value: StorageValue<PromptDraft>) => {
      try {
        getBackend()?.setItem(name, JSON.stringify(value.state));
      } catch {
        // Quota or blocked storage: keep the in-memory draft.
      }
    },
    removeItem: (name) => {
      try {
        getBackend()?.removeItem(name);
      } catch {
        // Nothing to clean up.
      }
    },
  };
}

/**
 * The prompt the user is composing on the landing page (web) or home screen (mobile).
 * Hydration is manual (`skipHydration`) so the server render and the first client render
 * agree; the web landing form calls `usePromptDraftStore.persist.rehydrate()` on mount.
 */
export const usePromptDraftStore = create<PromptDraftState>()(
  persist(
    (set) => ({
      ...defaultPromptDraft,
      isSubmitting: false,
      errorMessage: null,
      setPrompt: (prompt) => set({ prompt }),
      setTechStack: (techStack) => set({ techStack }),
      setMode: (mode) => set({ mode }),
      setSubmitting: (isSubmitting) => set({ isSubmitting }),
      setErrorMessage: (errorMessage) => set({ errorMessage }),
      resetDraft: () => set({ ...defaultPromptDraft, errorMessage: null }),
    }),
    {
      name: landingDraftStorageKey,
      storage: createPromptDraftStorage(),
      partialize: ({ prompt, techStack, mode }): PromptDraft => ({ prompt, techStack, mode }),
      skipHydration: true,
    }
  )
);
