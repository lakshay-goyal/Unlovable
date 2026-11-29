import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, test } from 'bun:test';

import { workspaceDirectory } from '../support/paths';

// TP20 (R16): wave-1 specs must never touch package.json or bun.lock.
const packageJsonPath = path.join(
  workspaceDirectory('apps/code-generation-worker'),
  'package.json'
);

describe('codeGeneration dependencies', () => {
  test('TP20 package.json declares every dependency a wave-1 spec needs', () => {
    const manifest = JSON.parse(readFileSync(packageJsonPath, 'utf8')) as {
      dependencies?: Record<string, string>;
    };

    expect(manifest.dependencies?.['@repo/generated-artifact-xml']).toBe('*');
    expect(manifest.dependencies?.['@repo/project-revisions']).toBe('*');
    expect(manifest.dependencies?.['@repo/shared-types']).toBe('*');
    expect(manifest.dependencies?.['@repo/validation-schemas']).toBe('*');
  });

  test('TP20 every declared dependency resolves from the codeGeneration app', async () => {
    for (const specifier of [
      '@repo/generated-artifact-xml',
      '@repo/project-revisions',
      '@repo/shared-types',
      '@repo/durable-job-runtime',
      '@repo/validation-schemas',
      'e2b',
    ]) {
      await expect(import(specifier)).resolves.toBeDefined();
    }
  });
});
