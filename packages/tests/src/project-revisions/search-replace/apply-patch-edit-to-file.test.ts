import { describe, expect, test } from 'bun:test';

import { applyFileEditsToFiles } from '@repo/project-revisions/src/search-replace/apply-file-edits.ts';
import { applyPatchEditToFileContent } from '@repo/project-revisions/src/search-replace/apply-patch-edit-to-file.ts';

import { loadSearchReplaceFixture } from './__fixtures__/load-search-replace-fixture';

const FUZZY_MINIMUM_SIMILARITY = 0.9;

describe('applyPatchEditToFileContent', () => {
  // TP08 (R5, E6)
  test('TP08 a three-block patch whose middle block fails reports block index 1', () => {
    const result = applyPatchEditToFileContent({
      fileContent: 'first();\nsecond();\nthird();\n',
      blocks: [
        { search: 'first();', replace: 'FIRST();' },
        { search: 'missing();', replace: 'MISSING();' },
        { search: 'third();', replace: 'THIRD();' },
      ],
      fuzzyMinimumSimilarity: FUZZY_MINIMUM_SIMILARITY,
    });

    expect(result).toEqual({ status: 'failed', reason: 'search_not_found', failedBlockIndex: 1 });
  });

  test('TP08 the file stays exactly as it was when the middle block fails', () => {
    const baseContent = 'first();\nsecond();\nthird();\n';

    const result = applyFileEditsToFiles({
      baseFiles: [{ path: 'src/steps.ts', content: baseContent }],
      edits: [
        {
          operation: 'patch',
          path: 'src/steps.ts',
          blocks: [
            { search: 'first();', replace: 'FIRST();' },
            { search: 'missing();', replace: 'MISSING();' },
            { search: 'third();', replace: 'THIRD();' },
          ],
        },
      ],
      fuzzyMinimumSimilarity: FUZZY_MINIMUM_SIMILARITY,
    });

    expect(result.files).toEqual([{ path: 'src/steps.ts', content: baseContent }]);
    expect(result.outcomes).toEqual([
      { path: 'src/steps.ts', status: 'failed', reason: 'search_not_found', failedBlockIndex: 1 },
    ]);
    expect(result.changedPaths).toEqual([]);
  });

  // TP08 (R5, E7)
  test('TP08 an empty or blank SEARCH fails at its block index', () => {
    const emptySearch = applyPatchEditToFileContent({
      fileContent: 'const a = 1;\n',
      blocks: [{ search: '', replace: 'const b = 2;' }],
      fuzzyMinimumSimilarity: FUZZY_MINIMUM_SIMILARITY,
    });
    const blankSearch = applyPatchEditToFileContent({
      fileContent: 'const a = 1;\n',
      blocks: [
        { search: 'const a = 1;', replace: 'const a = 2;' },
        { search: '  \n  ', replace: 'const b = 2;' },
      ],
      fuzzyMinimumSimilarity: FUZZY_MINIMUM_SIMILARITY,
    });

    expect(emptySearch).toEqual({
      status: 'failed',
      reason: 'search_not_found',
      failedBlockIndex: 0,
    });
    expect(blankSearch).toEqual({
      status: 'failed',
      reason: 'search_not_found',
      failedBlockIndex: 1,
    });
  });

  // TP08 (R6)
  test('TP08 a patch using exact then whitespace matching reports whitespace', () => {
    const result = applyPatchEditToFileContent({
      fileContent: 'function a() {\n    return 1;\n}\nconst b = 2;\n',
      blocks: [
        { search: 'const b = 2;', replace: 'const b = 3;' },
        {
          search: '  function a() {\n      return 1;\n  }',
          replace: '  function a() {\n      return 10;\n  }',
        },
      ],
      fuzzyMinimumSimilarity: FUZZY_MINIMUM_SIMILARITY,
    });

    expect(result).toEqual({
      status: 'applied',
      content: 'function a() {\n    return 10;\n}\nconst b = 3;\n',
      strategy: 'whitespace',
    });
  });

  test('TP08 a patch using fuzzy then exact matching reports fuzzy', () => {
    const fixture = loadSearchReplaceFixture('near-miss-typo');

    const result = applyPatchEditToFileContent({
      fileContent: fixture.baseFile,
      blocks: [...fixture.blocks, { search: "from 'react';", replace: "from 'preact/compat';" }],
      fuzzyMinimumSimilarity: FUZZY_MINIMUM_SIMILARITY,
    });

    expect(result).toEqual({
      status: 'applied',
      content: fixture.expectedContent!.replace("from 'react';", "from 'preact/compat';"),
      strategy: 'fuzzy',
    });
  });

  // TP09 (R1, R5)
  test('TP09 a block that searches for text produced by the previous block applies in order', () => {
    const fixture = loadSearchReplaceFixture('block-order-dependency');

    const result = applyPatchEditToFileContent({
      fileContent: fixture.baseFile,
      blocks: fixture.blocks,
      fuzzyMinimumSimilarity: FUZZY_MINIMUM_SIMILARITY,
    });

    expect(result).toEqual({
      status: 'applied',
      content: fixture.expectedContent!,
      strategy: 'exact',
    });
  });

  // TP21 (R2, R3)
  test('TP21 two trimmed-line hits and no exact hit fail as ambiguous and leave the file unchanged', () => {
    const baseContent =
      'function one() {\n    a();\n    b();\n}\nfunction two() {\n    a();\n    b();\n}\n';
    const blocks = [
      { search: 'function one() {', replace: 'function first() {' },
      { search: '  a();\n  b();', replace: '  c();' },
    ];

    const perFile = applyPatchEditToFileContent({
      fileContent: baseContent,
      blocks,
      fuzzyMinimumSimilarity: FUZZY_MINIMUM_SIMILARITY,
    });
    const wholeSet = applyFileEditsToFiles({
      baseFiles: [{ path: 'src/calls.ts', content: baseContent }],
      edits: [{ operation: 'patch', path: 'src/calls.ts', blocks }],
      fuzzyMinimumSimilarity: FUZZY_MINIMUM_SIMILARITY,
    });

    expect(perFile).toEqual({ status: 'failed', reason: 'search_ambiguous', failedBlockIndex: 1 });
    expect(wholeSet.files).toEqual([{ path: 'src/calls.ts', content: baseContent }]);
    expect(wholeSet.changedPaths).toEqual([]);
  });
});
