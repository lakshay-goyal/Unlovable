import { createHash } from 'node:crypto';

import { describe, expect, test } from 'bun:test';

import {
  buildRevisionManifest,
  calculateSha256Hex,
} from '@repo/project-revisions/src/commits/revision-manifest.ts';

function languageFromExtension(path: string): string {
  return path.endsWith('.tsx') ? 'tsx' : path.endsWith('.css') ? 'css' : 'text';
}

describe('revision manifest', () => {
  // TP02 (R5)
  test('TP02 calculateSha256Hex returns the lowercase hex sha256 of the UTF-8 text', () => {
    expect(calculateSha256Hex('hello')).toBe(
      '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824'
    );
  });

  test('TP02 the manifest lists every file with its sha256, UTF-8 byte size and language', () => {
    const manifest = buildRevisionManifest({
      projectId: 'project-1',
      revisionId: 'revision-1',
      files: [
        { path: 'src/App.tsx', content: 'export const café = 1;' },
        { path: 'src/index.css', content: 'body {}' },
      ],
      getLanguage: languageFromExtension,
    });

    expect(manifest).toEqual({
      schema: 'unlovable/manifest@1',
      projectId: 'project-1',
      revisionId: 'revision-1',
      files: [
        {
          path: 'src/App.tsx',
          sha256: createHash('sha256').update('export const café = 1;', 'utf8').digest('hex'),
          bytes: 23, // "é" takes two bytes in UTF-8
          language: 'tsx',
        },
        {
          path: 'src/index.css',
          sha256: createHash('sha256').update('body {}', 'utf8').digest('hex'),
          bytes: 7,
          language: 'css',
        },
      ],
    });
  });
});
