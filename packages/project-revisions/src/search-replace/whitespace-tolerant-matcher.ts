// Step 2 of the matching ladder: the model may have changed indentation or
// dropped trailing spaces, so compare lines after trimming them. Exactly one
// window of file lines must match; the REPLACE lines are re-indented to fit.

// Step 2 of the matching ladder: the model may have changed indentation or
// dropped trailing spaces, so compare lines after trimming them. Exactly one
// window of file lines must match; the REPLACE lines are re-indented to fit.
// Step 2 of the matching ladder: the model may have changed indentation or
// dropped trailing spaces, so compare lines after trimming them. Exactly one
// window of file lines must match; the REPLACE lines are re-indented to fit.
// Step 2 of the matching ladder: the model may have changed indentation or
// dropped trailing spaces, so compare lines after trimming them. Exactly one
// window of file lines must match; the REPLACE lines are re-indented to fit.
import { createLineWindowMatch, prepareSearchAndReplaceLines } from './line-window';

import type { BlockMatch } from '@repo/shared-types/project-revisions/search-replace/block-match';

function doesWindowMatchTrimmedLines(input: {
  fileLines: string[];
  startLine: number;
  trimmedSearchLines: string[];
}): boolean {
  for (let offset = 0; offset < input.trimmedSearchLines.length; offset++) {
    const fileLine = input.fileLines[input.startLine + offset]!;
    if (fileLine.trim() !== input.trimmedSearchLines[offset]) return false;
  }
  return true;
}

export function findWhitespaceTolerantMatch(input: {
  fileContent: string;
  search: string;
  replace: string;
}): BlockMatch {
  // Step 1: split into lines; drop blank SEARCH edges.
  const fileLines = input.fileContent.split('\n');
  const prepared = prepareSearchAndReplaceLines(input);
  const searchLineCount = prepared.searchLines.length;
  if (searchLineCount === 0) return { status: 'not_found' };

  // Step 2: compare trimmed lines so indentation and trailing spaces do not matter.
  const trimmedSearchLines = prepared.searchLines.map((line) => line.trim());

  // Step 3: try every window of the same line count.
  const matchingStartLines: number[] = [];
  for (let startLine = 0; startLine + searchLineCount <= fileLines.length; startLine++) {
    if (doesWindowMatchTrimmedLines({ fileLines, startLine, trimmedSearchLines })) {
      matchingStartLines.push(startLine);
    }
  }

  // Step 4: exactly one window may match.
  if (matchingStartLines.length === 0) return { status: 'not_found' };
  if (matchingStartLines.length > 1) return { status: 'ambiguous' };

  // Step 5: turn that window into character offsets and a re-indented replacement.
  return createLineWindowMatch({
    fileLines,
    startLine: matchingStartLines[0]!,
    prepared,
    strategy: 'whitespace',
  });
}
