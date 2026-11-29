import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, test } from 'bun:test';

import { workspaceDirectory } from '../support/paths';

// TP20 (R16): wave-1 specs must never touch package.json or bun.lock.
const packageJsonPath = path.join(workspaceDirectory('apps/codeGeneration'), 'package.json');

describe('codeGeneration dependencies', () => {
  test('TP20 package.json declares every dependency a wave-1 spec needs', () => {
    const manifest = JSON.parse(readFileSync(packageJsonPath, 'utf8')) as {
      dependencies?: Record<string, string>;
    };

    expect(manifest.dependencies?.['@repo/artifact-xml']).toBe('*');
    expect(manifest.dependencies?.['@repo/revisions']).toBe('*');
    expect(manifest.dependencies?.['@repo/types']).toBe('*');
    expect(manifest.dependencies?.['@repo/validation']).toBe('*');
  });

  test('TP20 every declared dependency resolves from the codeGeneration app', async () => {
    for (const specifier of [
      '@repo/artifact-xml',
      '@repo/revisions',
      '@repo/types',
      '@repo/pipeline-runtime',
      '@repo/validation',
      'e2b',
    ]) {
      await expect(import(specifier)).resolves.toBeDefined();
    }
  });
});
