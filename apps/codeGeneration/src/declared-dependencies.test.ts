import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, test } from 'bun:test';

// TP20 (R16): wave-1 specs must never touch package.json or bun.lock.
const packageJsonPath = path.resolve(import.meta.dir, '../package.json');

describe('codeGeneration dependencies', () => {
  test('TP20 package.json declares every dependency a wave-1 spec needs', () => {
    const manifest = JSON.parse(readFileSync(packageJsonPath, 'utf8')) as {
      dependencies?: Record<string, string>;
    };

    expect(manifest.dependencies?.['@repo/artifact-xml']).toBe('*');
    expect(manifest.dependencies?.['@repo/revisions']).toBe('*');
    expect(manifest.dependencies?.['@repo/types']).toBe('*');
    expect(manifest.dependencies?.zod).toBe('4.4.3');
  });

  test('TP20 every declared dependency resolves from the codeGeneration app', async () => {
    for (const specifier of [
      '@repo/artifact-xml',
      '@repo/revisions',
      '@repo/revisions/testing',
      '@repo/types',
      '@repo/pipeline-runtime',
      '@repo/pipeline-runtime/testing',
      'zod',
      'e2b',
    ]) {
      await expect(import(specifier)).resolves.toBeDefined();
    }
  });
});
