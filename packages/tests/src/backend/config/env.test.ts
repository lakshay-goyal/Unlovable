import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, test } from 'bun:test';

import { parseBackendEnv } from '@repo/utils/config/backend';

import { repositoryRoot, workspaceDirectory } from '../../support/paths';

// env.ts reads process.env once at import, so each case loads it in a fresh Bun process.
const backendRoot = workspaceDirectory('apps/backend');
const newVariableNames = [
  'PREVIEW_HEARTBEAT_INTERVAL_MS',
  'PREVIEW_PRESENCE_WINDOW_MS',
  'MAX_ACTIVE_GENERATIONS_PER_USER',
];

function loadEnvironmentModule(overrides: Record<string, string>) {
  const environment: Record<string, string> = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (value !== undefined && !newVariableNames.includes(name)) environment[name] = value;
  }
  const result = Bun.spawnSync({
    cmd: [
      process.execPath,
      '-e',
      `const { env } = await import('@repo/utils/config/backend'); console.log(JSON.stringify({
        previewHeartbeatIntervalMs: env.previewHeartbeatIntervalMs,
        previewPresenceWindowMs: env.previewPresenceWindowMs,
        maxActiveGenerationsPerUser: env.maxActiveGenerationsPerUser,
      }));`,
    ],
    cwd: backendRoot,
    env: { ...environment, ...overrides },
    stdout: 'pipe',
    stderr: 'pipe',
  });
  return {
    exitCode: result.exitCode,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  };
}

describe('backend environment', () => {
  // TP35 (R17)
  test('TP35 the new values default to 30000, 90000 and 2', () => {
    const loaded = loadEnvironmentModule({});

    expect(loaded.exitCode).toBe(0);
    expect(JSON.parse(loaded.stdout.trim().split('\n').at(-1) ?? '{}')).toEqual({
      previewHeartbeatIntervalMs: 30_000,
      previewPresenceWindowMs: 90_000,
      maxActiveGenerationsPerUser: 2,
    });
  });

  test('TP35 overrides are read as numbers', () => {
    const loaded = loadEnvironmentModule({
      PREVIEW_HEARTBEAT_INTERVAL_MS: '15000',
      MAX_ACTIVE_GENERATIONS_PER_USER: '5',
    });

    expect(JSON.parse(loaded.stdout.trim().split('\n').at(-1) ?? '{}')).toMatchObject({
      previewHeartbeatIntervalMs: 15_000,
      maxActiveGenerationsPerUser: 5,
    });
  });

  test('TP35 a non-numeric heartbeat interval fails at boot naming the variable', () => {
    const loaded = loadEnvironmentModule({ PREVIEW_HEARTBEAT_INTERVAL_MS: 'abc' });

    expect(loaded.exitCode).not.toBe(0);
    expect(loaded.stderr).toContain('PREVIEW_HEARTBEAT_INTERVAL_MS');
  });

  // TP40 (R17) — edge cases from edge-case-finder
  test('TP40 a blank heartbeat interval uses the default instead of 0', () => {
    const loaded = loadEnvironmentModule({ PREVIEW_HEARTBEAT_INTERVAL_MS: '' });

    expect(JSON.parse(loaded.stdout.trim().split('\n').at(-1) ?? '{}')).toMatchObject({
      previewHeartbeatIntervalMs: 30_000,
    });
  });

  test('TP35 every new variable is listed in .env.Backend.example and turbo.json', () => {
    const exampleFile = readFileSync(
      path.join(repositoryRoot, 'packages/utils/src/env/examples/.env.Backend.example'),
      'utf8'
    );
    const turbo = JSON.parse(readFileSync(path.join(repositoryRoot, 'turbo.json'), 'utf8')) as {
      globalEnv: string[];
    };

    for (const name of newVariableNames) {
      expect(exampleFile).toMatch(new RegExp(`^#?\\s*${name}=`, 'm'));
      expect(turbo.globalEnv).toContain(name);
    }
  });
});

describe('parseBackendEnv', () => {
  function errorMessageOf(run: () => unknown): string {
    try {
      run();
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
    throw new Error('expected the environment to be rejected');
  }

  test('uses the documented defaults when nothing is set', () => {
    expect(parseBackendEnv({})).toEqual({
      port: 3002,
      redisUrl: 'redis://localhost:6379',
      planOrchestratorUrl: 'http://localhost:3003',
      planOrchestratorWsUrl: undefined,
      codegenOrchestratorUrl: 'http://localhost:3004',
      codegenOrchestratorWsUrl: undefined,
      codegenerationControlUrl: 'http://localhost:3005',
      codegenerationControlPublicUrl: 'http://localhost:3005',
      codegenerationSandboxHeartbeatIntervalMs: 60_000,
      allowedOrigins: ['http://localhost:3001', 'http://127.0.0.1:3001'],
      previewHeartbeatIntervalMs: 30_000,
      previewPresenceWindowMs: 90_000,
      maxActiveGenerationsPerUser: 2,
    });
  });

  test('reads valid overrides and falls the public control URL back to the control URL', () => {
    const parsed = parseBackendEnv({
      PORT: '4002',
      PLAN_ORCHESTRATOR_WS_URL: 'wss://plans.example.com/ws/plans',
      CODEGENERATION_CONTROL_URL: 'http://codegeneration:3005',
      BACKEND_ALLOWED_ORIGINS: 'https://app.example.com, http://localhost:3001',
    });

    expect(parsed).toMatchObject({
      port: 4002,
      planOrchestratorWsUrl: 'wss://plans.example.com/ws/plans',
      codegenerationControlUrl: 'http://codegeneration:3005',
      codegenerationControlPublicUrl: 'http://codegeneration:3005',
      allowedOrigins: ['https://app.example.com', 'http://localhost:3001'],
    });
  });

  test('rejects a non-numeric PORT naming the variable instead of listening on NaN', () => {
    expect(errorMessageOf(() => parseBackendEnv({ PORT: 'abc' }))).toContain('PORT');
  });

  test('rejects an orchestrator URL that is not a URL naming the variable', () => {
    expect(errorMessageOf(() => parseBackendEnv({ PLAN_ORCHESTRATOR_URL: 'plans' }))).toContain(
      'PLAN_ORCHESTRATOR_URL'
    );
  });

  test('rejects an allowed origin that is not a URL naming the variable', () => {
    expect(
      errorMessageOf(() => parseBackendEnv({ BACKEND_ALLOWED_ORIGINS: 'localhost' }))
    ).toContain('BACKEND_ALLOWED_ORIGINS');
  });

  test('names an invalid REDIS_URL without echoing the credentials it carries', () => {
    const message = errorMessageOf(() =>
      parseBackendEnv({ REDIS_URL: 'redis//default:s3cret-pass@redis:6379' })
    );

    expect(message).toContain('REDIS_URL');
    expect(message).not.toContain('s3cret-pass');
  });

  test('rejects a zero sandbox heartbeat interval naming the variable', () => {
    expect(
      errorMessageOf(() => parseBackendEnv({ CODEGENERATION_SANDBOX_HEARTBEAT_INTERVAL_MS: '0' }))
    ).toContain('CODEGENERATION_SANDBOX_HEARTBEAT_INTERVAL_MS');
  });
});
