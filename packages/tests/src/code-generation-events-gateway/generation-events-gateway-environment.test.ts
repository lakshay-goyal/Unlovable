import { describe, expect, test } from 'bun:test';
import { parseCodegenOrchestratorConfig } from 'code-generation-events-gateway/src/generation-events-gateway-environment.ts';

function errorMessageOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error('expected the configuration to be rejected');
}

describe('codegen orchestrator configuration', () => {
  test('uses the documented defaults when nothing is set', () => {
    expect(parseCodegenOrchestratorConfig({})).toEqual({
      port: 3004,
      redisUrl: 'redis://localhost:6379',
      redisRetryMs: 2_000,
    });
  });

  test('reads valid overrides as numbers and treats blank values as unset', () => {
    expect(
      parseCodegenOrchestratorConfig({
        CODEGEN_ORCHESTRATOR_PORT: '4100',
        REDIS_URL: 'redis://redis:6379',
        REDIS_RETRY_MS: '',
      })
    ).toEqual({ port: 4100, redisUrl: 'redis://redis:6379', redisRetryMs: 2_000 });
  });

  test('rejects a non-numeric port naming the variable', () => {
    expect(
      errorMessageOf(() => parseCodegenOrchestratorConfig({ CODEGEN_ORCHESTRATOR_PORT: 'abc' }))
    ).toContain('CODEGEN_ORCHESTRATOR_PORT');
  });

  test('rejects a port above 65535 naming the variable', () => {
    expect(
      errorMessageOf(() => parseCodegenOrchestratorConfig({ CODEGEN_ORCHESTRATOR_PORT: '70000' }))
    ).toContain('CODEGEN_ORCHESTRATOR_PORT');
  });

  test('rejects a Redis URL that is not a URL naming the variable', () => {
    expect(
      errorMessageOf(() => parseCodegenOrchestratorConfig({ REDIS_URL: 'not a url' }))
    ).toContain('REDIS_URL');
  });

  test('rejects a negative retry backoff naming the variable', () => {
    expect(
      errorMessageOf(() => parseCodegenOrchestratorConfig({ REDIS_RETRY_MS: '-5' }))
    ).toContain('REDIS_RETRY_MS');
  });
});
