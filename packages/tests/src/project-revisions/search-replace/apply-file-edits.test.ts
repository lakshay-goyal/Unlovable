import { describe, expect, test } from 'bun:test';

import { applyFileEditsToFiles } from '@repo/project-revisions/src/search-replace/apply-file-edits.ts';

import { loadSearchReplaceFixture } from './__fixtures__/load-search-replace-fixture';

import type { FileEdit } from '@repo/shared-types/generated-artifact-xml/artifact-xml-types';
import type { RevisionFile } from '@repo/shared-types/project-revisions/revision-types';

const FUZZY_MINIMUM_SIMILARITY = 0.9;

function applyEdits(baseFiles: RevisionFile[], edits: FileEdit[]) {
  return applyFileEditsToFiles({
    baseFiles,
    edits,
    fuzzyMinimumSimilarity: FUZZY_MINIMUM_SIMILARITY,
  });
}

describe('applyFileEditsToFiles — create, rewrite and delete', () => {
  const baseFiles: RevisionFile[] = [
    { path: 'src/existing.ts', content: 'export const old = 1;\n' },
  ];

  // TP10 (R7)
  test('TP10 create adds a new file', () => {
    const result = applyEdits(baseFiles, [
      { operation: 'create', path: 'src/new.ts', content: 'export const fresh = 1;\n' },
    ]);

    expect(result.outcomes).toEqual([
      { path: 'src/new.ts', status: 'applied', strategy: 'create' },
    ]);
    expect(result.files).toEqual([
      { path: 'src/existing.ts', content: 'export const old = 1;\n' },
      { path: 'src/new.ts', content: 'export const fresh = 1;\n' },
    ]);
    expect(result.changedPaths).toEqual(['src/new.ts']);
  });

  // TP10 (R7, E8)
  test('TP10 create on a file that already exists fails and keeps the file', () => {
    const result = applyEdits(baseFiles, [
      { operation: 'create', path: 'src/existing.ts', content: 'overwritten\n' },
    ]);

    expect(result.outcomes[0]).toMatchObject({
      path: 'src/existing.ts',
      status: 'failed',
      reason: 'file_already_exists',
    });
    expect(result.files).toEqual(baseFiles);
    expect(result.changedPaths).toEqual([]);
  });

  test('TP10 rewrite replaces an existing file and creates a missing one', () => {
    const result = applyEdits(baseFiles, [
      { operation: 'rewrite', path: 'src/existing.ts', content: 'export const old = 2;\n' },
      { operation: 'rewrite', path: 'src/brand-new.ts', content: 'export const added = 1;\n' },
    ]);

    expect(result.outcomes).toEqual([
      { path: 'src/existing.ts', status: 'applied', strategy: 'rewrite' },
      { path: 'src/brand-new.ts', status: 'applied', strategy: 'rewrite' },
    ]);
    expect(result.files).toEqual([
      { path: 'src/brand-new.ts', content: 'export const added = 1;\n' },
      { path: 'src/existing.ts', content: 'export const old = 2;\n' },
    ]);
    expect(result.changedPaths).toEqual(['src/brand-new.ts', 'src/existing.ts']);
  });

  test('TP10 delete removes an existing file', () => {
    const result = applyEdits(baseFiles, [{ operation: 'delete', path: 'src/existing.ts' }]);

    expect(result.outcomes).toEqual([
      { path: 'src/existing.ts', status: 'applied', strategy: 'delete' },
    ]);
    expect(result.files).toEqual([]);
    expect(result.changedPaths).toEqual(['src/existing.ts']);
  });

  // TP10 (R7, E8)
  test('TP10 delete and patch on a missing file fail with file_missing', () => {
    const result = applyEdits(baseFiles, [
      { operation: 'delete', path: 'src/missing.ts' },
      { operation: 'patch', path: 'src/missing.ts', blocks: [{ search: 'a', replace: 'b' }] },
    ]);

    expect(result.outcomes[0]).toMatchObject({
      path: 'src/missing.ts',
      status: 'failed',
      reason: 'file_missing',
    });
    expect(result.outcomes[1]).toMatchObject({
      path: 'src/missing.ts',
      status: 'failed',
      reason: 'file_missing',
    });
    expect(result.files).toEqual(baseFiles);
    expect(result.changedPaths).toEqual([]);
  });
});

describe('applyFileEditsToFiles — a mixed reply', () => {
  // TP11 (R8, R9, E9, E11, E12)
  test('TP11 returns sorted files, outcomes in edit order and only real differences as changed', () => {
    const result = applyEdits(
      [
        { path: 'src/z.ts', content: 'export const z = 1;\n' },
        { path: './src/m.ts', content: 'export const m = 1;\n' },
        { path: 'src/d.ts', content: 'export const d = 1;\n' },
      ],
      [
        { operation: 'patch', path: 'src/z.ts', blocks: [{ search: 'z = 1', replace: 'z = 2' }] },
        { operation: 'create', path: 'src/a.ts', content: 'export const a = 1;\n' },
        // A later edit sees the result of an earlier one.
        { operation: 'patch', path: 'src/a.ts', blocks: [{ search: 'a = 1', replace: 'a = 2' }] },
        // Two edits that end where they started: not a real change (E12).
        { operation: 'patch', path: 'src/m.ts', blocks: [{ search: 'm = 1', replace: 'm = 2' }] },
        { operation: 'patch', path: 'src/m.ts', blocks: [{ search: 'm = 2', replace: 'm = 1' }] },
        // Edit then delete of the same file: absent, but changed (E11).
        { operation: 'patch', path: 'src/d.ts', blocks: [{ search: 'd = 1', replace: 'd = 5' }] },
        { operation: 'delete', path: 'src/d.ts' },
        // Unsafe paths change nothing (E9).
        { operation: 'create', path: '../../etc/hosts', content: 'evil' },
        { operation: 'rewrite', path: '/abs.ts', content: 'evil' },
      ]
    );

    expect(result.files).toEqual([
      { path: 'src/a.ts', content: 'export const a = 2;\n' },
      { path: 'src/m.ts', content: 'export const m = 1;\n' },
      { path: 'src/z.ts', content: 'export const z = 2;\n' },
    ]);
    expect(result.outcomes).toHaveLength(9);
    expect(result.outcomes.slice(0, 7)).toEqual([
      { path: 'src/z.ts', status: 'applied', strategy: 'exact' },
      { path: 'src/a.ts', status: 'applied', strategy: 'create' },
      { path: 'src/a.ts', status: 'applied', strategy: 'exact' },
      { path: 'src/m.ts', status: 'applied', strategy: 'exact' },
      { path: 'src/m.ts', status: 'applied', strategy: 'exact' },
      { path: 'src/d.ts', status: 'applied', strategy: 'exact' },
      { path: 'src/d.ts', status: 'applied', strategy: 'delete' },
    ]);
    expect(result.outcomes[7]).toMatchObject({ status: 'failed', reason: 'invalid_path' });
    expect(result.outcomes[8]).toMatchObject({ status: 'failed', reason: 'invalid_path' });
    expect(result.changedPaths).toEqual(['src/a.ts', 'src/d.ts', 'src/z.ts']);
  });

  test('TP11 an empty path is rejected as invalid', () => {
    const result = applyEdits([], [{ operation: 'create', path: '', content: 'x' }]);

    expect(result.outcomes[0]).toMatchObject({ status: 'failed', reason: 'invalid_path' });
    expect(result.files).toEqual([]);
    expect(result.changedPaths).toEqual([]);
  });

  // TP12 (R2, E2)
  test('TP12 an ambiguous anchor reports search_ambiguous and leaves the base content', () => {
    const fixture = loadSearchReplaceFixture('ambiguous-anchor');

    const result = applyEdits(
      [{ path: 'src/layout.html', content: fixture.baseFile }],
      [{ operation: 'patch', path: 'src/layout.html', blocks: fixture.blocks }]
    );

    expect(result.outcomes).toEqual([
      {
        path: 'src/layout.html',
        status: 'failed',
        reason: fixture.expectedFailure!,
        failedBlockIndex: 0,
      },
    ]);
    expect(result.files).toEqual([{ path: 'src/layout.html', content: fixture.baseFile }]);
    expect(result.changedPaths).toEqual([]);
  });
});

describe('applyFileEditsToFiles — Windows line endings', () => {
  // TP22 (R9, E10)
  test('TP22 CRLF in create and rewrite content is stored as LF', () => {
    const result = applyEdits(
      [{ path: 'src/b.ts', content: 'one\r\ntwo\r\n' }],
      [
        { operation: 'create', path: 'src/a.ts', content: 'x\r\ny\r\n' },
        // Same text as the base, only the line endings differ: not a change.
        { operation: 'rewrite', path: 'src/b.ts', content: 'one\ntwo\n' },
      ]
    );

    expect(result.files).toEqual([
      { path: 'src/a.ts', content: 'x\ny\n' },
      { path: 'src/b.ts', content: 'one\ntwo\n' },
    ]);
    expect(result.changedPaths).toEqual(['src/a.ts']);
  });

  test('TP22 an untouched CRLF base file comes back as LF and is not changed', () => {
    const result = applyEdits([{ path: 'src/a.ts', content: 'x\r\ny\r\n' }], []);

    expect(result.files).toEqual([{ path: 'src/a.ts', content: 'x\ny\n' }]);
    expect(result.outcomes).toEqual([]);
    expect(result.changedPaths).toEqual([]);
  });

  test('TP22 a block written with CRLF matches an LF file exactly', () => {
    const result = applyEdits(
      [{ path: 'src/a.ts', content: 'const a = 1;\nconst b = 2;\n' }],
      [
        {
          operation: 'patch',
          path: 'src/a.ts',
          blocks: [
            { search: 'const a = 1;\r\nconst b = 2;', replace: 'const a = 1;\r\nconst b = 3;' },
          ],
        },
      ]
    );

    expect(result.outcomes).toEqual([{ path: 'src/a.ts', status: 'applied', strategy: 'exact' }]);
    expect(result.files).toEqual([{ path: 'src/a.ts', content: 'const a = 1;\nconst b = 3;\n' }]);
  });
});
