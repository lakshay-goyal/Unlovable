import { describe, expect, test } from 'bun:test';
import { retrieveRankedComponents } from 'plan-generation-worker/src/features/plans/design-plan-generation/component-library-retrieval.ts';

import type {
  ComponentRetrievalDependencies,
  ComponentSearchHit,
  ComponentVectorStore,
} from '@repo/shared-types/plan-generation-worker/features/plans/design-plan-generation/component-library-retrieval';

const COLLECTION = 'unlovable_components';

function hit(subcategory: string, score: number, chunkIndex = 0): ComponentSearchHit {
  return {
    score,
    payload: {
      category: 'Components',
      subcategory,
      title: `${subcategory} block`,
      source: `Components/${subcategory}/1.md`,
      chunkIndex,
      content: `${subcategory} chunk ${chunkIndex}`,
    },
  };
}

type FakeStoreOptions = {
  groupedHits?: ComponentSearchHit[];
  groupedError?: Error;
  plainHits?: ComponentSearchHit[];
  collections?: string[];
  documents?: Record<string, ComponentSearchHit[]>;
};

/** In-memory stand-in for the Qdrant client; records which search ran. */
function fakeVectorStore(options: FakeStoreOptions) {
  const calls: string[] = [];
  const store: ComponentVectorStore = {
    async getCollections() {
      return { collections: (options.collections ?? [COLLECTION]).map((name) => ({ name })) };
    },
    async searchPointGroups(_name, request) {
      calls.push(`grouped:${request.group_by}:${request.group_size}`);
      if (options.groupedError) throw options.groupedError;
      return { groups: (options.groupedHits ?? []).map((groupHit) => ({ hits: [groupHit] })) };
    },
    async search() {
      calls.push('plain');
      return options.plainHits ?? [];
    },
    async scroll(_name, request) {
      const source = request.filter.must[0]?.match.value ?? '';
      return { points: options.documents?.[source] ?? [] };
    },
  };
  return { store, calls };
}

function dependencies(store: ComponentVectorStore): ComponentRetrievalDependencies {
  return { createEmbeddings: async (texts) => texts.map(() => [0.1, 0.2]), vectorStore: store };
}

describe('retrieveRankedComponents', () => {
  test('a landing page request surfaces every matching component type, not only the hero', async () => {
    const { store, calls } = fakeVectorStore({
      groupedHits: [
        hit('HeroSection', 0.82),
        hit('Navbar', 0.8),
        hit('Pricing', 0.78),
        hit('Footer', 0.75),
      ],
    });

    const components = await retrieveRankedComponents('SaaS landing page', dependencies(store));

    expect(calls).toEqual(['grouped:subcategory:1']);
    expect(components.map((component) => component.componentType).sort()).toEqual([
      'Footer',
      'HeroSection',
      'Navbar',
      'Pricing',
    ]);
    expect(components.map((component) => component.priority)).toEqual([1, 2, 3, 4]);
  });

  test('falls back to a plain chunk search when grouped search fails', async () => {
    const { store, calls } = fakeVectorStore({
      groupedError: new Error('Bad request: index required for group_by'),
      plainHits: [hit('HeroSection', 0.8, 0), hit('HeroSection', 0.7, 1), hit('Features', 0.79)],
    });

    const components = await retrieveRankedComponents('landing page', dependencies(store));

    expect(calls).toEqual(['grouped:subcategory:1', 'plain']);
    expect(components.map((component) => component.componentType).sort()).toEqual([
      'Features',
      'HeroSection',
    ]);
  });

  test('falls back to a plain chunk search when grouped search returns no groups', async () => {
    const { store, calls } = fakeVectorStore({
      groupedHits: [],
      plainHits: [hit('Dashboard', 0.9)],
    });

    const components = await retrieveRankedComponents('analytics dashboard', dependencies(store));

    expect(calls).toEqual(['grouped:subcategory:1', 'plain']);
    expect(components.map((component) => component.componentType)).toEqual(['Dashboard']);
  });

  test('each ranked component carries its whole source document, reassembled in chunk order', async () => {
    const { store } = fakeVectorStore({
      groupedHits: [hit('Pricing', 0.9)],
      documents: {
        'Components/Pricing/1.md': [
          { payload: { chunkIndex: 1, content: 'export function Pricing() {}' } },
          { payload: { chunkIndex: 0, content: '# Pricing tiers' } },
        ],
      },
    });

    const [pricing] = await retrieveRankedComponents('pricing page', dependencies(store));

    expect(pricing?.content).toBe('# Pricing tiers\nexport function Pricing() {}');
  });

  test('returns no components when no collection carries the library prefix', async () => {
    const { store, calls } = fakeVectorStore({ collections: ['other_collection'] });

    await expect(retrieveRankedComponents('landing page', dependencies(store))).resolves.toEqual(
      []
    );
    expect(calls).toEqual([]);
  });

  test('returns no components when the embedding comes back empty', async () => {
    const { store, calls } = fakeVectorStore({ groupedHits: [hit('Navbar', 0.9)] });

    const components = await retrieveRankedComponents('landing page', {
      createEmbeddings: async () => [],
      vectorStore: store,
    });

    expect(components).toEqual([]);
    expect(calls).toEqual([]);
  });
});
