import { describe, expect, test } from 'bun:test';
import { extractKnownFilePathsFromErrorText } from 'code-generation-worker/src/features/edits/context/error-path-extraction.ts';

import { loadBaseAppFiles, readEditFixture } from '../__test-helpers__/edit-test-setup';

describe('file paths named in preview error output', () => {
  // TP06 (R14, E14)
  test('TP06 a Next.js build error yields only project paths, without the app directory, in order of first mention', () => {
    const paths = extractKnownFilePathsFromErrorText({
      errorText: readEditFixture('next-build-error.txt'),
      knownPaths: new Set([
        'app/page.tsx',
        'app/layout.tsx',
        'app/globals.css',
        'components/hero.tsx',
      ]),
      appDirectory: '/home/user/app',
    });

    expect(paths).toEqual(['app/page.tsx', 'components/hero.tsx']);
  });

  test('TP06 a Vite error yields the broken component first and drops node_modules paths', () => {
    const paths = extractKnownFilePathsFromErrorText({
      errorText: readEditFixture('vite-error.txt'),
      knownPaths: new Set(loadBaseAppFiles().map((file) => file.path)),
      appDirectory: '/home/user/app',
    });

    expect(paths).toEqual(['src/components/hero.tsx', 'src/App.tsx']);
  });

  test('TP06 error text naming no project file yields an empty list', () => {
    const paths = extractKnownFilePathsFromErrorText({
      errorText: 'Error: listen EADDRINUSE: address already in use :::3000',
      knownPaths: new Set(['src/App.tsx']),
      appDirectory: null,
    });

    expect(paths).toEqual([]);
  });
});
