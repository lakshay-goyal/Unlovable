import { describe, expect, test } from 'bun:test';

import { applyFileEditsToFiles } from '@repo/project-revisions/src/search-replace/apply-file-edits.ts';

const FUZZY_MINIMUM_SIMILARITY = 0.9;

function patchFile(fileContent: string, search: string, replace: string) {
  return applyFileEditsToFiles({
    baseFiles: [{ path: 'src/file.ts', content: fileContent }],
    edits: [{ operation: 'patch', path: 'src/file.ts', blocks: [{ search, replace }] }],
    fuzzyMinimumSimilarity: FUZZY_MINIMUM_SIMILARITY,
  });
}

describe('line-window matching — blank lines copied into both SEARCH and REPLACE', () => {
  // Review 04 F2
  test('a trailing blank line in both SEARCH and REPLACE keeps the single blank line in the file', () => {
    const result = patchFile('  a\n  b\n\nc\n', 'a\nb\n\n', 'x\ny\n\n');

    expect(result.outcomes).toEqual([
      { path: 'src/file.ts', status: 'applied', strategy: 'whitespace' },
    ]);
    expect(result.files).toEqual([{ path: 'src/file.ts', content: '  x\n  y\n\nc\n' }]);
  });

  // Review 04 F2
  test('a leading blank line in both SEARCH and REPLACE adds no blank line above the edit', () => {
    const result = patchFile('b\n\n    a\nc\n', '\n  a\n', '\n  x\n');

    expect(result.outcomes).toEqual([
      { path: 'src/file.ts', status: 'applied', strategy: 'whitespace' },
    ]);
    expect(result.files).toEqual([{ path: 'src/file.ts', content: 'b\n\n    x\nc\n' }]);
  });
});
