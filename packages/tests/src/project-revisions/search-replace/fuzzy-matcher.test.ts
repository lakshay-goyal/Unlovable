import { describe, expect, test } from 'bun:test';

import { findFuzzyMatch } from '@repo/project-revisions/src/search-replace/fuzzy-matcher.ts';
import {
  FUZZY_MATCH_MAXIMUM_FILE_LINES,
  FUZZY_MATCH_MAXIMUM_SEARCH_LINES,
} from '@repo/utils/constants/revisions/search-replace';

import {
  applyFoundMatchToContent,
  loadSearchReplaceFixture,
} from './__fixtures__/load-search-replace-fixture';

describe('findFuzzyMatch', () => {
  // TP06 (R4, E3)
  test('TP06 a SEARCH with one misspelled identifier is matched fuzzily at 0.9', () => {
    const fixture = loadSearchReplaceFixture('near-miss-typo');
    const block = fixture.blocks[0]!;

    const match = findFuzzyMatch({
      fileContent: fixture.baseFile,
      search: block.search,
      replace: block.replace,
      minimumSimilarity: 0.9,
    });

    expect(match.status).toBe('found');
    if (match.status !== 'found') return;
    expect(match.strategy).toBe('fuzzy');
    expect(applyFoundMatchToContent({ fileContent: fixture.baseFile, ...match })).toBe(
      fixture.expectedContent!
    );
  });

  test('TP06 the same typo is not found when 0.99 similarity is required', () => {
    const fixture = loadSearchReplaceFixture('near-miss-typo');
    const block = fixture.blocks[0]!;

    const match = findFuzzyMatch({
      fileContent: fixture.baseFile,
      search: block.search,
      replace: block.replace,
      minimumSimilarity: 0.99,
    });

    expect(match).toEqual({ status: 'not_found' });
  });

  // TP07 (R4, E4)
  test('TP07 two equally similar windows give not found instead of a guess', () => {
    const match = findFuzzyMatch({
      fileContent: 'alpha();\nbeta();\ngamma();\nalpha();\nbeta();\ndelta();\n',
      search: 'alpha();\nbetx();',
      replace: 'alpha();\nbeta(1);',
      minimumSimilarity: 0.8,
    });

    expect(match).toEqual({ status: 'not_found' });
  });

  // TP07 (R4, E5)
  test('TP07 a file over the line limit skips fuzzy matching and finishes quickly', () => {
    const fileLines: string[] = [];
    for (let lineNumber = 0; lineNumber < 5_000; lineNumber++) {
      fileLines.push(`const unique${lineNumber} = ${lineNumber};`);
    }
    expect(fileLines.length).toBeGreaterThan(FUZZY_MATCH_MAXIMUM_FILE_LINES);

    const startedAt = performance.now();
    const match = findFuzzyMatch({
      fileContent: fileLines.join('\n'),
      // One typo away from line 2500, so it would match if the file were small.
      search: 'const unique2500 = 2501;',
      replace: 'const unique2500 = 0;',
      minimumSimilarity: 0.9,
    });
    const elapsedMilliseconds = performance.now() - startedAt;

    expect(match).toEqual({ status: 'not_found' });
    expect(elapsedMilliseconds).toBeLessThan(1_000);
  });

  test('TP07 a SEARCH over the line limit skips fuzzy matching', () => {
    const lines: string[] = [];
    for (let lineNumber = 0; lineNumber <= FUZZY_MATCH_MAXIMUM_SEARCH_LINES; lineNumber++) {
      lines.push(`line ${lineNumber};`);
    }
    const searchLines = [...lines];
    searchLines[10] = 'lime 10;';

    const match = findFuzzyMatch({
      fileContent: lines.join('\n'),
      search: searchLines.join('\n'),
      replace: 'replaced;',
      minimumSimilarity: 0.9,
    });

    expect(match).toEqual({ status: 'not_found' });
  });

  // TP23 (R4)
  test('TP23 a SEARCH longer than the file is not found without throwing', () => {
    const match = findFuzzyMatch({
      fileContent: 'a\nb',
      search: 'a\nb\nc',
      replace: 'x',
      minimumSimilarity: 0.5,
    });

    expect(match).toEqual({ status: 'not_found' });
  });

  test('TP23 a file with exactly one window and one typo is matched fuzzily', () => {
    const fileContent = 'alpha();\nbeta();\ngamma();';

    const match = findFuzzyMatch({
      fileContent,
      search: 'alpha();\nbetx();\ngamma();',
      replace: 'alpha();\nbeta(2);\ngamma();',
      minimumSimilarity: 0.9,
    });

    expect(match.status).toBe('found');
    if (match.status !== 'found') return;
    expect(match.strategy).toBe('fuzzy');
    expect(applyFoundMatchToContent({ fileContent, ...match })).toBe(
      'alpha();\nbeta(2);\ngamma();'
    );
  });

  test('a large non-matching SEARCH in a big file is not found without blocking the worker', () => {
    // 1,500 code-like lines and a 40-line SEARCH with the same shape but other
    // names and numbers: every window is close enough that the old exhaustive
    // Levenshtein scan ran for over a minute.
    const fileLines: string[] = [];
    for (let lineNumber = 0; lineNumber < 1_500; lineNumber++) {
      fileLines.push(
        `  const value${lineNumber} = computeTotal(items[${lineNumber % 13}], { offset: ${lineNumber} });`
      );
    }
    const searchLines: string[] = [];
    for (let lineNumber = 0; lineNumber < 40; lineNumber++) {
      searchLines.push(
        `  const result${lineNumber + 7_000} = computeTotals(entries[${lineNumber % 11}], { shift: ${lineNumber * 9} });`
      );
    }

    const startedAt = performance.now();
    const match = findFuzzyMatch({
      fileContent: fileLines.join('\n'),
      search: searchLines.join('\n'),
      replace: 'replaced();',
      minimumSimilarity: 0.9,
    });
    const elapsedMilliseconds = performance.now() - startedAt;

    expect(match).toEqual({ status: 'not_found' });
    expect(elapsedMilliseconds).toBeLessThan(2_000);
  });

  test('a SEARCH with one typo is still found near the end of a big file', () => {
    const fileLines: string[] = [];
    for (let lineNumber = 0; lineNumber < 1_500; lineNumber++) {
      fileLines.push(`  const value${lineNumber} = computeTotal(items, ${lineNumber});`);
    }
    const fileContent = fileLines.join('\n');
    const searchLines = fileLines.slice(1_400, 1_440);
    searchLines[20] = searchLines[20]!.replace('computeTotal', 'computeTotel');

    const match = findFuzzyMatch({
      fileContent,
      search: searchLines.join('\n'),
      replace: 'replaced();',
      minimumSimilarity: 0.9,
    });

    expect(match.status).toBe('found');
    if (match.status !== 'found') return;
    expect(match.strategy).toBe('fuzzy');
    expect(applyFoundMatchToContent({ fileContent, ...match })).toBe(
      [...fileLines.slice(0, 1_400), 'replaced();', ...fileLines.slice(1_440)].join('\n')
    );
  });
});
