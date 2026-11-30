// Step 3 of the matching ladder: the model may have misspelled something in
// the SEARCH. Score every window of file lines by text similarity and accept
// the best one only when it is similar enough AND clearly better than the
// runner-up. Bounded by size so a huge file cannot stall a worker.

// Step 3 of the matching ladder: the model may have misspelled something in
// the SEARCH. Score every window of file lines by text similarity and accept
// the best one only when it is similar enough AND clearly better than the
// runner-up. Bounded by size so a huge file cannot stall a worker.
// Step 3 of the matching ladder: the model may have misspelled something in
// the SEARCH. Score every window of file lines by text similarity and accept
// the best one only when it is similar enough AND clearly better than the
// runner-up. Bounded by size so a huge file cannot stall a worker.
// Step 3 of the matching ladder: the model may have misspelled something in
// the SEARCH. Score every window of file lines by text similarity and accept
// the best one only when it is similar enough AND clearly better than the
// runner-up. Bounded by size so a huge file cannot stall a worker.
import {
  FUZZY_MATCH_MAXIMUM_FILE_LINES,
  FUZZY_MATCH_MAXIMUM_SEARCH_LINES,
  FUZZY_MATCH_MINIMUM_LEAD,
} from '@repo/utils/constants/revisions/search-replace';

import { calculateLevenshteinDistance } from './levenshtein-distance';
import { createLineWindowMatch, prepareSearchAndReplaceLines } from './line-window';

import type { BlockMatch } from '@repo/shared-types/project-revisions/search-replace/block-match';

/** 1 minus distance over the longer length; 1 when both texts are empty. */
export function calculateTextSimilarity(first: string, second: string): number {
  const longerLength = Math.max(first.length, second.length);
  if (longerLength === 0) return 1;
  return 1 - calculateLevenshteinDistance(first, second) / longerLength;
}

function joinTrimmedLines(lines: string[]): string {
  return lines.map((line) => line.trim()).join('\n');
}

export function findFuzzyMatch(input: {
  fileContent: string;
  search: string;
  replace: string;
  minimumSimilarity: number;
}): BlockMatch {
  // Step 1: guard the size limits before doing any expensive work.
  const fileLines = input.fileContent.split('\n');
  const prepared = prepareSearchAndReplaceLines(input);
  const searchLineCount = prepared.searchLines.length;
  if (fileLines.length > FUZZY_MATCH_MAXIMUM_FILE_LINES) return { status: 'not_found' };
  if (searchLineCount === 0 || searchLineCount > FUZZY_MATCH_MAXIMUM_SEARCH_LINES) {
    return { status: 'not_found' };
  }

  // Step 2: score every window; remember the best and the second best.
  const searchText = joinTrimmedLines(prepared.searchLines);
  let bestStartLine = -1;
  let bestSimilarity = 0;
  let secondBestSimilarity = 0;
  for (let startLine = 0; startLine + searchLineCount <= fileLines.length; startLine++) {
    const windowLines = fileLines.slice(startLine, startLine + searchLineCount);
    const similarity = calculateTextSimilarity(joinTrimmedLines(windowLines), searchText);
    if (bestStartLine === -1 || similarity > bestSimilarity) {
      secondBestSimilarity = bestSimilarity;
      bestSimilarity = similarity;
      bestStartLine = startLine;
      continue;
    }
    if (similarity > secondBestSimilarity) secondBestSimilarity = similarity;
  }

  // Step 3: accept only a clear, similar-enough winner.
  if (bestStartLine === -1) return { status: 'not_found' };
  if (bestSimilarity < input.minimumSimilarity) return { status: 'not_found' };
  if (bestSimilarity - secondBestSimilarity < FUZZY_MATCH_MINIMUM_LEAD) {
    return { status: 'not_found' };
  }

  return createLineWindowMatch({
    fileLines,
    startLine: bestStartLine,
    prepared,
    strategy: 'fuzzy',
  });
}
