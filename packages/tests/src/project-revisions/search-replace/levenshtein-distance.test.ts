import { describe, expect, test } from 'bun:test';

import { calculateTextSimilarity } from '@repo/project-revisions/src/search-replace/fuzzy-matcher.ts';
import {
  calculateBoundedLevenshteinDistance,
  calculateLevenshteinDistance,
} from '@repo/project-revisions/src/search-replace/levenshtein-distance.ts';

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

describe('calculateBoundedLevenshteinDistance', () => {
  test('gives the exact distance when it is within the limit', () => {
    expect(calculateBoundedLevenshteinDistance('kitten', 'sitting', 3).distance).toBe(3);
    expect(calculateBoundedLevenshteinDistance('kitten', 'sitting', 10).distance).toBe(3);
    expect(calculateBoundedLevenshteinDistance('', 'abc', 3).distance).toBe(3);
    expect(calculateBoundedLevenshteinDistance('same', 'same', 0).distance).toBe(0);
  });

  test('reports one over the limit when the texts are further apart', () => {
    expect(calculateBoundedLevenshteinDistance('kitten', 'sitting', 2).distance).toBe(3);
    expect(calculateBoundedLevenshteinDistance('abc', 'xyz', 1).distance).toBe(2);
    expect(calculateBoundedLevenshteinDistance('a', 'abcdef', 2)).toEqual({
      distance: 3,
      cellsComputed: 0,
    });
  });

  test('agrees with the full distance on generated pairs for every limit', () => {
    const alphabet = 'ab c;';
    let seed = 7;
    const nextRandom = (): number => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed / 2_147_483_648;
    };
    const randomText = (): string => {
      const length = Math.floor(nextRandom() * 12);
      let text = '';
      for (let index = 0; index < length; index++) {
        text += alphabet[Math.floor(nextRandom() * alphabet.length)];
      }
      return text;
    };

    for (let pair = 0; pair < 300; pair++) {
      const first = randomText();
      const second = randomText();
      const exact = calculateLevenshteinDistance(first, second);
      for (let limit = 0; limit <= 12; limit++) {
        const bounded = calculateBoundedLevenshteinDistance(first, second, limit).distance;
        expect(bounded).toBe(exact <= limit ? exact : limit + 1);
      }
    }
  });
});
