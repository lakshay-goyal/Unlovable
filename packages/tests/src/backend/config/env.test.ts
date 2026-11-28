import { repositoryRoot, workspaceDirectory } from '../../support/paths';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, test } from 'bun:test';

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
      `const { env } = await import('./src/config/env.ts'); console.log(JSON.stringify({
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
      path.join(repositoryRoot, 'apps/docker/env/.env.Backend.example'),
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
