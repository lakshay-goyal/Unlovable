import { describe, expect, test } from 'bun:test';

import {
  countOccurrences,
  findExactMatch,
} from '@repo/project-revisions/src/search-replace/exact-matcher.ts';

import { applyFoundMatchToContent } from './__fixtures__/load-search-replace-fixture';

describe('findExactMatch', () => {
  // TP03 (R1)
  test('TP03 a SEARCH that appears once is found with the REPLACE text unchanged', () => {
    const fileContent = 'const a = 1;\nconst b = 2;\n';

    const match = findExactMatch({ fileContent, search: 'const b = 2;', replace: 'const b = 3;' });

    expect(match).toEqual({
      status: 'found',
      startIndex: 13,
      endIndex: 25,
      replacementText: 'const b = 3;',
      strategy: 'exact',
    });
  });

  // TP03 (R2)
  test('TP03 a SEARCH that appears more than once is ambiguous', () => {
    const match = findExactMatch({
      fileContent: '<div>\n  <div>A</div>\n</div>\n',
      search: '</div>',
      replace: '</div>\n<footer />',
    });

    expect(match).toEqual({ status: 'ambiguous' });
  });

  test('TP03 a SEARCH that never appears is not found', () => {
    const match = findExactMatch({
      fileContent: 'const a = 1;',
      search: 'const z = 9;',
      replace: '',
    });

    expect(match).toEqual({ status: 'not_found' });
  });

  // TP19 (R2)
  test('TP19 overlapping repeats count as two occurrences and are ambiguous', () => {
    expect(countOccurrences('x\nx\nx\n', 'x\nx\n')).toBe(2);
    expect(countOccurrences('aaa', 'aa')).toBe(2);

    const match = findExactMatch({ fileContent: 'x\nx\nx\n', search: 'x\nx\n', replace: 'y\n' });

    expect(match).toEqual({ status: 'ambiguous' });
  });

  // TP20 (R1)
  test('TP20 dollar patterns in REPLACE are inserted literally', () => {
    const fileContent = 'const a = 1;';
    const replace = "'$&' + $' + $$";

    const match = findExactMatch({ fileContent, search: '1', replace });

    expect(match.status).toBe('found');
    if (match.status !== 'found') return;
    expect(applyFoundMatchToContent({ fileContent, ...match })).toBe("const a = '$&' + $' + $$;");
  });
});
