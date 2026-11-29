import { describe, expect, test } from 'bun:test';
import {
  DEFAULT_DESIGN_MODEL,
  parseDesignConfig,
} from 'plan-generation-worker/src/features/plans/design-plan-generation/design-generation-config.ts';

function errorMessageOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error('expected the configuration to be rejected');
}

describe('design pipeline configuration', () => {
  test('uses the documented defaults when nothing is set', () => {
    expect(parseDesignConfig({})).toEqual({
      QDRANT_COLLECTION_PREFIX: 'unlovable_',
      PLAN_RETRIEVAL_CANDIDATES: 64,
      PLAN_MAX_COMPONENTS: 12,
      PLAN_ANCHOR_FLOOR: 0.55,
      PLAN_COMPONENT_EXCERPT_CHARS: 600,
      PLAN_DOCUMENT_CHUNK_LIMIT: 256,
      PLAN_COMPONENT_CONTENT_CHARS: 20_000,
      OPENROUTER_DESIGN_MODEL: DEFAULT_DESIGN_MODEL,
      PLAN_DESIGN_MAX_TOKENS: 16_000,
      PLAN_DESIGN_TEMPERATURE: 0.4,
    });
  });

  test('reads valid overrides as typed values', () => {
    const config = parseDesignConfig({
      QDRANT_COLLECTION_PREFIX: 'staging_',
      PLAN_MAX_COMPONENTS: '20',
      PLAN_ANCHOR_FLOOR: '0.7',
      PLAN_DESIGN_TEMPERATURE: '0',
      PLAN_DESIGN_MAX_TOKENS: '',
    });

    expect(config).toMatchObject({
      QDRANT_COLLECTION_PREFIX: 'staging_',
      PLAN_MAX_COMPONENTS: 20,
      PLAN_ANCHOR_FLOOR: 0.7,
      PLAN_DESIGN_TEMPERATURE: 0,
      PLAN_DESIGN_MAX_TOKENS: 16_000,
    });
  });

  test('rejects a fractional component limit naming the variable', () => {
    expect(errorMessageOf(() => parseDesignConfig({ PLAN_MAX_COMPONENTS: '2.5' }))).toContain(
      'PLAN_MAX_COMPONENTS'
    );
  });

  test('rejects an anchor floor above 1 naming the variable', () => {
    expect(errorMessageOf(() => parseDesignConfig({ PLAN_ANCHOR_FLOOR: '1.5' }))).toContain(
      'PLAN_ANCHOR_FLOOR'
    );
  });

  test('rejects a non-numeric design temperature naming the variable', () => {
    expect(errorMessageOf(() => parseDesignConfig({ PLAN_DESIGN_TEMPERATURE: 'warm' }))).toContain(
      'PLAN_DESIGN_TEMPERATURE'
    );
  });
});
