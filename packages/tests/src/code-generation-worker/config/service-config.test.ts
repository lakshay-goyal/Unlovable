import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, test } from 'bun:test';

import { readServiceConfiguration } from '@repo/utils/config/code-generation-service';

import { repositoryRoot } from '../../support/paths';

const configurationVariableNames = [
  'REDIS_URL',
  'CODEGENERATION_ROLES',
  'CODEGEN_WORKER_CONCURRENCY',
  'PREVIEW_WORKER_CONCURRENCY',
  'JOB_MAX_ATTEMPTS',
  'JOB_LEASE_EXTEND_INTERVAL_MS',
  'JOB_RECLAIM_IDLE_MS',
  'JOB_BLOCK_TIMEOUT_MS',
  'OPENROUTER_API_KEY',
  'OPENROUTER_CODEGEN_MODEL',
  'OPENROUTER_EDIT_MODEL',
  'OPENROUTER_FALLBACK_MODEL',
  'OPENROUTER_CODEGEN_TEMPERATURE',
  'LLM_IDLE_TIMEOUT_MS',
  'LLM_TOTAL_TIMEOUT_MS',
  'LLM_MAX_CONTINUATIONS',
  'EDIT_CONTEXT_MAX_CHARACTERS',
  'EDIT_FUZZY_MINIMUM_SIMILARITY',
  'EDIT_THREAD_HISTORY_TURNS',
  'PREVIEW_SANDBOX_IDLE_TIMEOUT_MS',
  'PREVIEW_KEEPALIVE_INTERVAL_MS',
  'PREVIEW_PRESENCE_WINDOW_MS',
  'PREVIEW_PAUSED_KILL_AFTER_MS',
  'PREVIEW_LOCK_TTL_MS',
  'PREVIEW_MAX_REPAIR_ATTEMPTS',
  'PREVIEW_INSTALL_TIMEOUT_MS',
  'PREVIEW_PROBE_TIMEOUT_MS',
  'E2B_SECURE',
];

function errorMessageOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return '';
}

describe('codeGeneration service configuration', () => {
  // TP21 (R9)
  test('TP21 an empty environment gives the documented defaults', () => {
    const configuration = readServiceConfiguration({});

    expect(configuration).toMatchObject({
      redisUrl: 'redis://localhost:6379',
      roles: ['codegen', 'preview', 'presence'],
      codegenWorkerConcurrency: 4,
      previewWorkerConcurrency: 3,
      jobMaxAttempts: 3,
      jobLeaseExtendIntervalMs: 30_000,
      jobReclaimIdleMs: 120_000,
      jobBlockTimeoutMs: 5_000,
      codegenModel: 'moonshotai/kimi-k2.5',
      editModel: 'moonshotai/kimi-k2.5',
      codegenTemperature: 0.2,
      llmIdleTimeoutMs: 60_000,
      llmTotalTimeoutMs: 600_000,
      llmMaxContinuations: 2,
      codegenComponentLibraryMaxCharacters: 120_000,
      editContextMaxCharacters: 60_000,
      editFuzzyMinimumSimilarity: 0.9,
      editThreadHistoryTurns: 6,
      previewSandboxIdleTimeoutMs: 300_000,
      previewKeepAliveIntervalMs: 30_000,
      previewPresenceWindowMs: 90_000,
      previewPausedKillAfterMs: 86_400_000,
      previewLockTtlMs: 180_000,
      previewMaxRepairAttempts: 2,
      previewInstallTimeoutMs: 180_000,
      previewProbeTimeoutMs: 120_000,
      e2bSecure: true,
    });
    expect(configuration.openRouterApiKey ?? null).toBeNull();
    expect(configuration.fallbackModel ?? null).toBeNull();
  });

  test('TP21 overrides are parsed and the edit model follows the codegen model', () => {
    const configuration = readServiceConfiguration({
      CODEGENERATION_ROLES: 'preview',
      CODEGEN_WORKER_CONCURRENCY: '8',
      OPENROUTER_CODEGEN_MODEL: 'vendor/model-a',
      OPENROUTER_FALLBACK_MODEL: 'vendor/model-b',
      OPENROUTER_CODEGEN_TEMPERATURE: '0.5',
      CODEGEN_COMPONENT_LIBRARY_MAX_CHARACTERS: '50000',
    });

    expect(configuration.roles).toEqual(['preview']);
    expect(configuration.codegenWorkerConcurrency).toBe(8);
    expect(configuration.codegenModel).toBe('vendor/model-a');
    expect(configuration.editModel).toBe('vendor/model-a');
    expect(configuration.fallbackModel).toBe('vendor/model-b');
    expect(configuration.codegenTemperature).toBe(0.5);
    expect(configuration.codegenComponentLibraryMaxCharacters).toBe(50_000);
    expect(readServiceConfiguration({ OPENROUTER_EDIT_MODEL: 'vendor/edit' }).editModel).toBe(
      'vendor/edit'
    );
  });

  test('TP21 an unknown role is rejected listing the allowed roles (E7)', () => {
    const message = errorMessageOf(() =>
      readServiceConfiguration({ CODEGENERATION_ROLES: 'codegen,banana' })
    );

    expect(message).toContain('CODEGENERATION_ROLES');
    for (const role of ['codegen', 'preview', 'presence']) expect(message).toContain(role);
  });

  test('TP21 a non-numeric concurrency is rejected naming the variable (E8)', () => {
    expect(
      errorMessageOf(() => readServiceConfiguration({ CODEGEN_WORKER_CONCURRENCY: 'abc' }))
    ).toContain('CODEGEN_WORKER_CONCURRENCY');
  });

  // TP39 (R9, R17) — edge cases from edge-case-finder
  test('TP39 E2B_SECURE reads "false"/"0" as false, "true"/"1" as true and rejects anything else', () => {
    expect(readServiceConfiguration({ E2B_SECURE: 'false' }).e2bSecure).toBe(false);
    expect(readServiceConfiguration({ E2B_SECURE: '0' }).e2bSecure).toBe(false);
    expect(readServiceConfiguration({ E2B_SECURE: 'true' }).e2bSecure).toBe(true);
    expect(readServiceConfiguration({ E2B_SECURE: '1' }).e2bSecure).toBe(true);
    expect(errorMessageOf(() => readServiceConfiguration({ E2B_SECURE: 'maybe' }))).toContain(
      'E2B_SECURE'
    );
  });

  // TP40 (R9, R17)
  test('TP40 a blank numeric value uses the default; zero or negative counts are rejected', () => {
    expect(
      readServiceConfiguration({ CODEGEN_WORKER_CONCURRENCY: '' }).codegenWorkerConcurrency
    ).toBe(4);
    expect(readServiceConfiguration({ JOB_MAX_ATTEMPTS: '' }).jobMaxAttempts).toBe(3);
    expect(
      errorMessageOf(() => readServiceConfiguration({ CODEGEN_WORKER_CONCURRENCY: '0' }))
    ).toContain('CODEGEN_WORKER_CONCURRENCY');
    expect(errorMessageOf(() => readServiceConfiguration({ JOB_MAX_ATTEMPTS: '-1' }))).toContain(
      'JOB_MAX_ATTEMPTS'
    );
  });

  // TP41 (R9, R10)
  test('TP41 roles are trimmed, blanks dropped, a blank value uses the default', () => {
    expect(readServiceConfiguration({ CODEGENERATION_ROLES: 'codegen, preview,' }).roles).toEqual([
      'codegen',
      'preview',
    ]);
    expect(readServiceConfiguration({ CODEGENERATION_ROLES: '' }).roles).toEqual([
      'codegen',
      'preview',
      'presence',
    ]);
    expect(
      errorMessageOf(() => readServiceConfiguration({ CODEGENERATION_ROLES: ' , ' }))
    ).toContain('CODEGENERATION_ROLES');
  });

  // TP22 (R17)
  test('TP22 every configuration variable is listed in .env.CodeGeneration.example and turbo.json', () => {
    const exampleFile = readFileSync(
      path.join(repositoryRoot, 'packages/utils/src/env/examples/.env.CodeGeneration.example'),
      'utf8'
    );
    const turbo = JSON.parse(readFileSync(path.join(repositoryRoot, 'turbo.json'), 'utf8')) as {
      globalEnv: string[];
    };
    const exampleNames = new Set(
      exampleFile
        .split('\n')
        .map((line) => line.replace(/^#\s*/, '').split('=')[0]?.trim())
        .filter(Boolean)
    );

    const missingFromExample = configurationVariableNames.filter((name) => !exampleNames.has(name));
    const missingFromTurbo = configurationVariableNames.filter(
      (name) => !turbo.globalEnv.includes(name)
    );

    expect(missingFromExample).toEqual([]);
    expect(missingFromTurbo).toEqual([]);
  });
});
