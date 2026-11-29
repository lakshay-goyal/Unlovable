import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, test } from 'bun:test';

import { workspaceDirectory } from '../support/paths';

// TP19 (R16): wave-1 specs must never touch package.json or bun.lock.
const packageJsonPath = path.join(workspaceDirectory('packages/revisions'), 'package.json');

const expectedDependencies: Record<string, string> = {
  '@repo/artifact-xml': '*',
  '@repo/config': '*',
  '@repo/db': '*',
  '@repo/types': '*',
  '@aws-sdk/client-s3': '^3.1065.0',
  diff: '8.0.4',
  'drizzle-orm': '^0.45.2',
  '@repo/validation': '*',
};

describe('revisions package dependencies', () => {
  test('TP19 package.json declares every dependency a wave-1 spec needs', () => {
    const manifest = JSON.parse(readFileSync(packageJsonPath, 'utf8')) as {
      name: string;
      dependencies?: Record<string, string>;
      exports?: Record<string, string>;
    };

    expect(manifest.name).toBe('@repo/revisions');
    expect(manifest.exports).toEqual({ '.': './src/index.ts', './src/*': './src/*' });
    for (const [name, version] of Object.entries(expectedDependencies)) {
      expect(manifest.dependencies?.[name]).toBe(version);
    }
  });

  test('TP19 every declared dependency resolves from the revisions package', async () => {
    for (const specifier of [
      '@repo/artifact-xml',
      '@repo/config/constants',
      '@repo/db/schema',
      '@repo/types',
      '@aws-sdk/client-s3',
      'diff',
      'drizzle-orm',
      '@repo/validation',
    ]) {
      await expect(import(specifier)).resolves.toBeDefined();
    }
    const { createTwoFilesPatch } = await import('diff');
    expect(typeof createTwoFilesPatch).toBe('function');
  });
});
