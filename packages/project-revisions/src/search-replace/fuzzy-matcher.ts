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
  FUZZY_MATCH_MAXIMUM_DISTANCE_CELLS,
  FUZZY_MATCH_MAXIMUM_FILE_LINES,
  FUZZY_MATCH_MAXIMUM_SEARCH_LINES,
  FUZZY_MATCH_MINIMUM_LEAD,
} from '@repo/utils/constants/revisions/search-replace';

import {
  calculateBoundedLevenshteinDistance,
  calculateLevenshteinDistance,
} from './levenshtein-distance';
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

const CHARACTER_HISTOGRAM_BUCKETS = 128;

function countCharacters(text: string): Int32Array {
  const histogram = new Int32Array(CHARACTER_HISTOGRAM_BUCKETS);
  for (let index = 0; index < text.length; index++) {
    histogram[text.charCodeAt(index) % CHARACTER_HISTOGRAM_BUCKETS]!++;
  }
  return histogram;
}

/**
 * A cheap lower bound on the Levenshtein distance: every edit changes the
 * character counts by at most two, so the distance is at least half of the
 * total count difference.
 */
function estimateMinimumDistance(firstHistogram: Int32Array, second: string): number {
  const secondHistogram = countCharacters(second);
  let totalDifference = 0;
  for (let bucket = 0; bucket < CHARACTER_HISTOGRAM_BUCKETS; bucket++) {
    totalDifference += Math.abs(firstHistogram[bucket]! - secondHistogram[bucket]!);
  }
  return Math.ceil(totalDifference / 2);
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

  // Step 2: score the windows; remember the best and the second best.
  // Only windows that could change the answer need an exact score: the winner
  // needs minimumSimilarity and a lead of MINIMUM_LEAD over the runner-up, so a
  // window below max(minimumSimilarity, best so far) - MINIMUM_LEAD can neither
  // win nor block the winner. Windows are scored most-promising first (by a
  // cheap character-count bound), the distance stops as soon as it passes that
  // cutoff, and the total work is capped so a big file cannot stall the worker.
  const searchText = joinTrimmedLines(prepared.searchLines);
  const searchHistogram = countCharacters(searchText);
  const candidates: { startLine: number; longerLength: number; similarityBound: number }[] = [];
  for (let startLine = 0; startLine + searchLineCount <= fileLines.length; startLine++) {
    const windowText = joinTrimmedLines(fileLines.slice(startLine, startLine + searchLineCount));
    const longerLength = Math.max(windowText.length, searchText.length);
    const similarityBound =
      longerLength === 0
        ? 1
        : 1 - estimateMinimumDistance(searchHistogram, windowText) / longerLength;
    candidates.push({ startLine, longerLength, similarityBound });
  }
  candidates.sort(
    (first, second) =>
      second.similarityBound - first.similarityBound || first.startLine - second.startLine
  );

  let cellsComputed = 0;
  let bestStartLine = -1;
  let bestSimilarity = 0;
  let secondBestSimilarity = 0;
  for (const candidate of candidates) {
    const cutoff = Math.max(input.minimumSimilarity, bestSimilarity) - FUZZY_MATCH_MINIMUM_LEAD;
    // Sorted by the bound, so no later window can reach the cutoff either.
    if (candidate.similarityBound < cutoff) break;

    let similarity = 1;
    if (candidate.longerLength > 0) {
      const windowText = joinTrimmedLines(
        fileLines.slice(candidate.startLine, candidate.startLine + searchLineCount)
      );
      const maximumDistance = Math.floor((1 - cutoff) * candidate.longerLength + 1e-9);
      const bounded = calculateBoundedLevenshteinDistance(windowText, searchText, maximumDistance);
      cellsComputed += bounded.cellsComputed;
      if (cellsComputed > FUZZY_MATCH_MAXIMUM_DISTANCE_CELLS) return { status: 'not_found' };
      if (bounded.distance > maximumDistance) continue;
      similarity = 1 - bounded.distance / candidate.longerLength;
    }

    const isNewBest =
      bestStartLine === -1 ||
      similarity > bestSimilarity ||
      (similarity === bestSimilarity && candidate.startLine < bestStartLine);
    if (isNewBest) {
      if (bestStartLine !== -1) secondBestSimilarity = bestSimilarity;
      bestSimilarity = similarity;
      bestStartLine = candidate.startLine;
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
