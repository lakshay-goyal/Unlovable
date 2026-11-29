import { beforeEach, describe, expect, test } from 'bun:test';

import {
  createPromptDraftStorage,
  usePromptDraftStore,
} from '@repo/client-state/src/prompt-draft-store.ts';
import { defaultPromptDraft, landingDraftStorageKey } from '@repo/service-integrations';

import type { DraftStorageBackend } from '@repo/shared-types/client-state/prompt-draft-store';

function memoryBackend(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  const backend: DraftStorageBackend = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
  };

  return { backend, values };
}

const throwingBackend: DraftStorageBackend = {
  getItem: () => {
    throw new Error('blocked');
  },
  setItem: () => {
    throw new Error('quota');
  },
  removeItem: () => {
    throw new Error('blocked');
  },
};

describe('createPromptDraftStorage', () => {
  test('reads the bare draft JSON the landing page always wrote', () => {
    const { backend } = memoryBackend({
      [landingDraftStorageKey]: JSON.stringify({
        prompt: 'todo',
        techStack: 'nextjs',
        mode: 'build',
      }),
    });

    expect(createPromptDraftStorage(() => backend).getItem(landingDraftStorageKey)).toEqual({
      state: { prompt: 'todo', techStack: 'nextjs', mode: 'build' },
      version: 0,
    });
  });

  test('also reads the zustand envelope format', async () => {
    const { backend } = memoryBackend({
      key: JSON.stringify({
        state: { prompt: 'x', techStack: 'reactjs', mode: 'plan' },
        version: 0,
      }),
    });

    expect((await createPromptDraftStorage(() => backend).getItem('key'))?.state.prompt).toBe('x');
  });

  test('normalizes unknown values to defaults', async () => {
    const { backend } = memoryBackend({
      key: JSON.stringify({ prompt: 42, techStack: 'cobol', mode: 'yolo' }),
    });

    expect((await createPromptDraftStorage(() => backend).getItem('key'))?.state).toEqual({
      ...defaultPromptDraft,
      prompt: '',
    });
  });

  test('returns null for missing or invalid JSON', () => {
    const { backend } = memoryBackend({ broken: '{not json' });
    const storage = createPromptDraftStorage(() => backend);

    expect(storage.getItem('missing')).toBeNull();
    expect(storage.getItem('broken')).toBeNull();
  });

  test('writes the bare draft, not the envelope', () => {
    const { backend, values } = memoryBackend();

    void createPromptDraftStorage(() => backend).setItem('key', {
      state: { prompt: 'p', techStack: 'reactjs', mode: 'plan' },
      version: 0,
    });

    expect(JSON.parse(values.get('key') ?? 'null')).toEqual({
      prompt: 'p',
      techStack: 'reactjs',
      mode: 'plan',
    });
  });

  test('is a no-op without a backend (React Native, SSR)', () => {
    const storage = createPromptDraftStorage(() => null);

    expect(storage.getItem('key')).toBeNull();
    expect(() => storage.setItem('key', { state: defaultPromptDraft, version: 0 })).not.toThrow();
    expect(() => storage.removeItem('key')).not.toThrow();
  });

  test('swallows storage that throws (blocked or full)', () => {
    const storage = createPromptDraftStorage(() => throwingBackend);

    expect(storage.getItem('key')).toBeNull();
    expect(() => storage.setItem('key', { state: defaultPromptDraft, version: 0 })).not.toThrow();
    expect(() => storage.removeItem('key')).not.toThrow();
  });
});

describe('usePromptDraftStore', () => {
  beforeEach(() => {
    usePromptDraftStore.setState({
      ...defaultPromptDraft,
      isSubmitting: false,
      errorMessage: null,
    });
  });

  test('setters update the draft', () => {
    const store = usePromptDraftStore.getState();
    store.setPrompt('build a blog');
    store.setTechStack('nextjs');
    store.setMode('build');

    const state = usePromptDraftStore.getState();
    expect(state.prompt).toBe('build a blog');
    expect(state.techStack).toBe('nextjs');
    expect(state.mode).toBe('build');
  });

  test('resetDraft restores defaults and clears the error', () => {
    const store = usePromptDraftStore.getState();
    store.setPrompt('x');
    store.setErrorMessage('bad');

    store.resetDraft();

    const state = usePromptDraftStore.getState();
    expect(state.prompt).toBe(defaultPromptDraft.prompt);
    expect(state.errorMessage).toBeNull();
  });

  test('persists only the draft fields', () => {
    const options = usePromptDraftStore.persist.getOptions();
    const persisted = options.partialize?.({
      ...usePromptDraftStore.getState(),
      prompt: 'p',
      isSubmitting: true,
      errorMessage: 'e',
    });

    expect(persisted).toEqual({
      prompt: 'p',
      techStack: defaultPromptDraft.techStack,
      mode: defaultPromptDraft.mode,
    });
    expect(options.name).toBe(landingDraftStorageKey);
    expect(options.skipHydration).toBe(true);
  });
});
