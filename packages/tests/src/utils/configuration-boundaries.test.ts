import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, test } from 'bun:test';

import {
  readMobileDevelopmentConfiguration,
  createLocalServiceEnvironment,
} from '@repo/utils/config/development';
import { DEFAULT_BACKEND_PORT } from '@repo/utils/constants/network/network';
import { REQUIRED_SECRETS_BY_SERVICE } from '@repo/utils/env/secrets/secret-contracts';

import { repositoryRoot } from '../support/paths';

const utilsRoot = path.join(repositoryRoot, 'packages/utils');
const exampleNames = new Set(
  [
    ...readFileSync(path.join(utilsRoot, '.env.example'), 'utf8').matchAll(
      /^#\s*([A-Z][A-Z0-9_]+)=/gm
    ),
  ].map((match) => match[1])
);

function sourceFiles(directory: string, pattern: string) {
  return [...new Bun.Glob(pattern).scanSync({ cwd: directory, onlyFiles: true })].map((file) =>
    path.join(directory, file)
  );
}

describe('central configuration boundaries', () => {
  test('runtime env reads and service schema fields are documented and passed through Turbo', () => {
    const turbo = JSON.parse(readFileSync(path.join(repositoryRoot, 'turbo.json'), 'utf8')) as {
      globalEnv: string[];
    };
    const files = [
      ...sourceFiles(path.join(repositoryRoot, 'apps'), '*/src/**/*.{ts,tsx,js}'),
      ...sourceFiles(path.join(repositoryRoot, 'packages'), '*/src/**/*.{ts,tsx,js,cjs}'),
      ...sourceFiles(path.join(repositoryRoot, 'scripts'), '*.js'),
      ...sourceFiles(path.join(repositoryRoot, 'apps/mobile/scripts'), '*.js'),
    ].filter((file) => !file.includes('/packages/tests/'));
    const missing: string[] = [];
    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      const names = new Set(
        [
          ...source.matchAll(
            /\b(?:process\.env|environment|runtimeEnv|mobileEnv|rootEnvironment)\.([A-Z][A-Z0-9_]+)/g
          ),
        ].map((match) => match[1] ?? '')
      );
      if (file.includes('/utils/src/env/')) {
        for (const match of source.matchAll(/^\s{2}([A-Z][A-Z0-9_]+):/gm)) {
          const name = match[1] ?? '';
          if (!name.startsWith('DEFAULT_')) names.add(name);
        }
      }
      for (const name of names) {
        if (!exampleNames.has(name) || !turbo.globalEnv.includes(name)) {
          missing.push(`${path.relative(repositoryRoot, file)}: ${name}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  test('service templates document every boot-required secret and gateway database connection', () => {
    const templates = {
      backend: 'Backend',
      codegeneration: 'CodeGeneration',
      plangeneration: 'PlanGeneration',
      'codegen-orchestrator': 'CodegenOrchestrator',
      'plan-orchestrator': 'PlanOrchestrator',
    } as const;
    for (const [service, names] of Object.entries(REQUIRED_SECRETS_BY_SERVICE)) {
      const name = templates[service as keyof typeof templates];
      const source = readFileSync(
        path.join(utilsRoot, `src/env/examples/.env.${name}.example`),
        'utf8'
      );
      for (const variable of [...names, 'DATABASE_URL']) {
        expect(source).toMatch(new RegExp(`^#?\\s*${variable}=`, 'm'));
      }
    }
  });

  test('client constants and public settings build without Node or infrastructure dependencies', async () => {
    const result = await Bun.build({
      entrypoints: [
        path.join(utilsRoot, 'src/constants/index.ts'),
        path.join(utilsRoot, 'src/env/clients/public-client.ts'),
        path.join(utilsRoot, 'src/env/clients/web-public.ts'),
      ],
      target: 'browser',
    });
    expect(result.logs.filter((log) => log.level === 'error')).toEqual([]);
    expect(result.success).toBe(true);
  });

  test('importing client constants does not validate unrelated server settings', () => {
    const result = Bun.spawnSync({
      cmd: [process.execPath, '-e', "await import('@repo/utils'); console.log('constants-ready');"],
      cwd: repositoryRoot,
      env: { ...process.env, DATABASE_URL: '', CODEGENERATION_ROLES: 'invalid-role' },
      stdout: 'pipe',
      stderr: 'pipe',
    });
    expect(result.exitCode).toBe(0);
    expect(result.stdout.toString().trim()).toBe('constants-ready');
  });

  test('moving the indexer config preserves the default corpus location', () => {
    const environment = { ...process.env };
    delete environment.INGESTION_DATA_DIR;
    const result = Bun.spawnSync({
      cmd: [
        process.execPath,
        '-e',
        "const { DATA_DIR } = await import('@repo/utils/config/component-indexing'); console.log(DATA_DIR);",
      ],
      cwd: repositoryRoot,
      env: environment,
      stdout: 'pipe',
      stderr: 'pipe',
    });
    expect(result.exitCode).toBe(0);
    expect(result.stdout.toString().trim()).toBe(
      path.join(repositoryRoot, 'packages/component-library-indexer/data')
    );
  });

  test('Node development scripts share defaults and preserve explicit device and service overrides', () => {
    expect(readMobileDevelopmentConfiguration({})).toMatchObject({
      backendPort: DEFAULT_BACKEND_PORT,
    });
    expect(
      readMobileDevelopmentConfiguration({
        EXPO_PUBLIC_BACKEND_PORT: '8080',
        MOBILE_START_BACKEND: '0',
        MOBILE_USE_NGROK: '1',
      })
    ).toMatchObject({ backendPort: '8080', shouldStartBackend: false, shouldUseNgrok: true });
    const environment = createLocalServiceEnvironment(
      {
        PLAN_ORCHESTRATOR_WS_URL: 'wss://plans.example.test',
        NEXT_PUBLIC_WEB_URL: 'https://web.example.test',
      },
      { CODEGENERATION_CONTROL_URL: 'https://control.example.test' },
      '192.168.1.20',
      'https://tunnel.example.test'
    );
    expect(environment).toMatchObject({
      PLAN_ORCHESTRATOR_WS_URL: 'wss://plans.example.test',
      CODEGEN_ORCHESTRATOR_WS_URL: 'ws://192.168.1.20:3004',
      CODEGENERATION_CONTROL_URL: 'https://control.example.test',
      EXPO_PUBLIC_AUTH_URL: 'https://tunnel.example.test',
    });
    expect(environment.BETTER_AUTH_TRUSTED_ORIGINS).toContain('https://web.example.test');
  });
});
