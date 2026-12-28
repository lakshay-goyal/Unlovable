import { describe, expect, test } from 'bun:test';

import { parseCodegenConfig, readOpenRouterApiKey } from '@repo/utils/config/code-generation';

function errorMessageOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error('expected the configuration to be rejected');
}

describe('codegen worker configuration', () => {
  test('uses the documented defaults when nothing is set', () => {
    expect(parseCodegenConfig({})).toEqual({
      nodeEnvironment: undefined,
      redisUrl: 'redis://localhost:6379',
      redisRetryMs: 2_000,
      sandboxRequestTimeoutMs: 120_000,
      sandboxCommandTimeoutMs: 120_000,
      sandboxInstallTimeoutMs: 180_000,
      sandboxBuildTimeoutMs: 240_000,
      sandboxStartTimeoutMs: 180_000,
      sandboxInitialTimeoutMs: 900_000,
      sandboxHeartbeatTimeoutMs: 180_000,
      sandboxKeepAliveIntervalMs: 30_000,
      sandboxBuildRepairAttempts: 2,
      buildRepairErrorChars: 6_000,
      buildRepairFilesChars: 60_000,
      startStderrPublishCap: 50,
      sandboxIncrementalSyncIntervalMs: 2_000,
      sandboxControlPort: 3005,
      sandboxControlAllowedOrigins: ['http://localhost:3001', 'http://127.0.0.1:3001'],
      e2bViteTemplate: undefined,
      e2bNextTemplate: undefined,
    });
  });

  test('reads valid overrides as typed values', () => {
    const config = parseCodegenConfig({
      E2B_BUILD_TIMEOUT_MS: '300000',
      CODEGEN_BUILD_REPAIR_ATTEMPTS: '0',
      CODEGENERATION_CONTROL_PORT: '4005',
      E2B_VITE_TEMPLATE: 'custom-vite',
      E2B_NEXT_TEMPLATE: '',
    });

    expect(config).toMatchObject({
      sandboxBuildTimeoutMs: 300_000,
      sandboxBuildRepairAttempts: 0,
      sandboxControlPort: 4005,
      e2bViteTemplate: 'custom-vite',
      e2bNextTemplate: undefined,
    });
  });

  test('prefers CODEGENERATION_ALLOWED_ORIGINS, then BACKEND_ALLOWED_ORIGINS', () => {
    expect(
      parseCodegenConfig({
        CODEGENERATION_ALLOWED_ORIGINS: 'http://web:3001, *',
        BACKEND_ALLOWED_ORIGINS: 'http://other:3001',
      }).sandboxControlAllowedOrigins
    ).toEqual(['http://web:3001', '*']);
    expect(
      parseCodegenConfig({ BACKEND_ALLOWED_ORIGINS: 'http://other:3001' })
        .sandboxControlAllowedOrigins
    ).toEqual(['http://other:3001']);
  });

  test('rejects a non-numeric sandbox timeout naming the variable', () => {
    expect(errorMessageOf(() => parseCodegenConfig({ E2B_BUILD_TIMEOUT_MS: 'slow' }))).toContain(
      'E2B_BUILD_TIMEOUT_MS'
    );
  });

  test('rejects a negative repair budget naming the variable', () => {
    expect(
      errorMessageOf(() => parseCodegenConfig({ CODEGEN_BUILD_REPAIR_ATTEMPTS: '-1' }))
    ).toContain('CODEGEN_BUILD_REPAIR_ATTEMPTS');
  });

  test('rejects an out-of-range control port naming the variable', () => {
    expect(
      errorMessageOf(() => parseCodegenConfig({ CODEGENERATION_CONTROL_PORT: '99999' }))
    ).toContain('CODEGENERATION_CONTROL_PORT');
  });

  test('rejects an allowed origin that is not a URL naming the variable', () => {
    expect(
      errorMessageOf(() => parseCodegenConfig({ CODEGENERATION_ALLOWED_ORIGINS: 'localhost' }))
    ).toContain('CODEGENERATION_ALLOWED_ORIGINS');
  });

  test('rejects a Redis URL that is not a URL naming the variable', () => {
    expect(errorMessageOf(() => parseCodegenConfig({ REDIS_URL: 'not a url' }))).toContain(
      'REDIS_URL'
    );
  });

  test('reads the OpenRouter key at call time and treats a blank key as missing', () => {
    expect(readOpenRouterApiKey({ OPENROUTER_API_KEY: 'sk-live' })).toBe('sk-live');
    expect(readOpenRouterApiKey({ OPENROUTER_API_KEY: '  ' })).toBeNull();
    expect(readOpenRouterApiKey({})).toBeNull();
  });
});
