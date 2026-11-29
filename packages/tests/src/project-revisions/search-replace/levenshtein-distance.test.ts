import { describe, expect, test } from 'bun:test';

import { calculateTextSimilarity } from '@repo/project-revisions/src/search-replace/fuzzy-matcher.ts';
import { calculateLevenshteinDistance } from '@repo/project-revisions/src/search-replace/levenshtein-distance.ts';

describe('calculateLevenshteinDistance', () => {
  // TP01 (R4)
  test('TP01 kitten becomes sitting with three single-character edits', () => {
    expect(calculateLevenshteinDistance('kitten', 'sitting')).toBe(3);
  });

  test('TP01 the distance from an empty text is the length of the other text', () => {
    expect(calculateLevenshteinDistance('', '')).toBe(0);
    expect(calculateLevenshteinDistance('', 'abc')).toBe(3);
    expect(calculateLevenshteinDistance('abcd', '')).toBe(4);
  });

  test('TP01 identical texts are zero edits apart', () => {
    expect(calculateLevenshteinDistance('const a = 1;', 'const a = 1;')).toBe(0);
  });
});

describe('calculateTextSimilarity', () => {
  // TP01 (R4)
  test('TP01 two empty texts are fully similar', () => {
    expect(calculateTextSimilarity('', '')).toBe(1);
  });

  test('TP01 similarity is one minus distance over the longer length', () => {
    // kitten -> sitting: distance 3, longer length 7.
    expect(calculateTextSimilarity('kitten', 'sitting')).toBeCloseTo(1 - 3 / 7, 10);
    expect(calculateTextSimilarity('same', 'same')).toBe(1);
    expect(calculateTextSimilarity('abc', 'xyz')).toBe(0);
  });
});
