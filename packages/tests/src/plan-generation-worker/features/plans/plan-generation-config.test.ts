import { describe, expect, test } from 'bun:test';

// config.ts reads process.env once at import and other tests in this process (model.test.ts) need a
// placeholder key in that snapshot, so set it before the first load of the module.
process.env.OPENROUTER_API_KEY ??= 'test-openrouter-key';

const { DEFAULT_QUERY_MODEL, parsePlanConfig } =
  await import('plan-generation-worker/src/features/plans/plan-generation-config.ts');

function errorMessageOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error('expected the configuration to be rejected');
}

describe('plan generation configuration', () => {
  test('uses the documented defaults when nothing is set', () => {
    expect(parsePlanConfig({})).toEqual({
      REDIS_URL: 'redis://localhost:6379',
      REDIS_RETRY_MS: 2_000,
      OPENROUTER_QUERY_MODEL: DEFAULT_QUERY_MODEL,
      PLAN_QUERY_MAX_CHARACTERS: 2_000,
      OPENROUTER_SITE_NAME: 'Unlovable',
      OPENROUTER_SITE_URL: 'https://unlovable.local',
      OPENROUTER_API_KEY: undefined,
    });
  });

  test('treats blank values as unset so the defaults apply', () => {
    const config = parsePlanConfig({ REDIS_RETRY_MS: '  ', OPENROUTER_API_KEY: '' });

    expect(config.REDIS_RETRY_MS).toBe(2_000);
    expect(config.OPENROUTER_API_KEY).toBeUndefined();
  });

  test('reads valid overrides as typed values', () => {
    const config = parsePlanConfig({
      REDIS_URL: 'redis://redis:6380',
      REDIS_RETRY_MS: '500',
      OPENROUTER_QUERY_MODEL: 'openai/gpt-5-mini',
      PLAN_QUERY_MAX_CHARACTERS: '4000',
      OPENROUTER_SITE_URL: 'https://example.com',
      OPENROUTER_API_KEY: 'key',
    });

    expect(config).toMatchObject({
      REDIS_URL: 'redis://redis:6380',
      REDIS_RETRY_MS: 500,
      OPENROUTER_QUERY_MODEL: 'openai/gpt-5-mini',
      PLAN_QUERY_MAX_CHARACTERS: 4_000,
      OPENROUTER_SITE_URL: 'https://example.com',
      OPENROUTER_API_KEY: 'key',
    });
  });

  test('rejects a non-numeric query limit naming the variable', () => {
    expect(errorMessageOf(() => parsePlanConfig({ PLAN_QUERY_MAX_CHARACTERS: 'lots' }))).toContain(
      'PLAN_QUERY_MAX_CHARACTERS'
    );
  });

  test('rejects a zero retry backoff naming the variable', () => {
    expect(errorMessageOf(() => parsePlanConfig({ REDIS_RETRY_MS: '0' }))).toContain(
      'REDIS_RETRY_MS'
    );
  });

  test('rejects a site URL that is not a URL naming the variable', () => {
    expect(errorMessageOf(() => parsePlanConfig({ OPENROUTER_SITE_URL: 'unlovable' }))).toContain(
      'OPENROUTER_SITE_URL'
    );
  });
});
