// Shared helpers for the two line-based matchers (whitespace-tolerant and
// fuzzy). Both look at "windows": a run of consecutive file lines as long as
// the SEARCH, and both turn a chosen window into a BlockMatch the same way.

// Shared helpers for the two line-based matchers (whitespace-tolerant and
// fuzzy). Both look at "windows": a run of consecutive file lines as long as
// the SEARCH, and both turn a chosen window into a BlockMatch the same way.
// Shared helpers for the two line-based matchers (whitespace-tolerant and
// fuzzy). Both look at "windows": a run of consecutive file lines as long as
// the SEARCH, and both turn a chosen window into a BlockMatch the same way.
// Shared helpers for the two line-based matchers (whitespace-tolerant and
// fuzzy). Both look at "windows": a run of consecutive file lines as long as
// the SEARCH, and both turn a chosen window into a BlockMatch the same way.
import type { EditMatchStrategy } from '@repo/shared-types/project-revisions/revision-types';
import type { BlockMatch } from '@repo/shared-types/project-revisions/search-replace/block-match';
import type { PreparedSearchAndReplace } from '@repo/shared-types/project-revisions/search-replace/line-window';

function isBlankLine(line: string): boolean {
  return line.trim().length === 0;
}

/**
 * Splits SEARCH and REPLACE into lines for line matching.
 * Leading and trailing blank SEARCH lines are dropped, so the first SEARCH
 * line is its first non-blank line. The same number of blank lines is dropped
 * from the start and end of REPLACE (only lines that are blank), because a
 * model copies the same blank-line context into both sides and the file keeps
 * its own blank lines outside the matched window.
 */
export function prepareSearchAndReplaceLines(input: {
  search: string;
  replace: string;
}): PreparedSearchAndReplace {
  const searchLines = input.search.split('\n');
  let leadingBlankCount = 0;
  while (searchLines.length > 0 && isBlankLine(searchLines[0]!)) {
    searchLines.shift();
    leadingBlankCount++;
  }
  let trailingBlankCount = 0;
  while (searchLines.length > 0 && isBlankLine(searchLines[searchLines.length - 1]!)) {
    searchLines.pop();
    trailingBlankCount++;
  }

  const replaceLines = input.replace.split('\n');
  for (let dropped = 0; dropped < leadingBlankCount; dropped++) {
    if (replaceLines.length === 0 || !isBlankLine(replaceLines[0]!)) break;
    replaceLines.shift();
  }
  for (let dropped = 0; dropped < trailingBlankCount; dropped++) {
    if (replaceLines.length === 0 || !isBlankLine(replaceLines[replaceLines.length - 1]!)) break;
    replaceLines.pop();
  }
  return { searchLines, replaceLines };
}

function readLeadingWhitespace(line: string): string {
  const leadingWhitespace = line.match(/^\s*/);
  return leadingWhitespace ? leadingWhitespace[0] : '';
}

/**
 * Moves every REPLACE line left or right by the indentation difference between
 * the file's first matched line and the SEARCH's first line. Extra indentation
 * is copied from the file line, so tabs stay tabs. Blank lines stay blank.
 */
function reindentReplacementLines(input: {
  replaceLines: string[];
  searchFirstLine: string;
  fileFirstMatchedLine: string;
}): string[] {
  const fileIndentation = readLeadingWhitespace(input.fileFirstMatchedLine);
  const searchIndentation = readLeadingWhitespace(input.searchFirstLine);
  const difference = fileIndentation.length - searchIndentation.length;

  const reindentedLines: string[] = [];
  for (const line of input.replaceLines) {
    if (isBlankLine(line) || difference === 0) {
      reindentedLines.push(line);
      continue;
    }
    if (difference > 0) {
      reindentedLines.push(fileIndentation.slice(0, difference) + line);
      continue;
    }
    // Remove up to `difference` leading whitespace characters, never more than the line has.
    const removableCount = Math.min(-difference, readLeadingWhitespace(line).length);
    reindentedLines.push(line.slice(removableCount));
  }
  return reindentedLines;
}

/**
 * Builds the found BlockMatch for the window that starts at `startLine`.
 * The window runs from the start of its first line to the end of its last
 * line, without that line's trailing newline.
 */
export function createLineWindowMatch(input: {
  fileLines: string[];
  startLine: number;
  prepared: PreparedSearchAndReplace;
  strategy: EditMatchStrategy;
}): BlockMatch {
  const { fileLines, startLine, prepared } = input;
  const lastLine = startLine + prepared.searchLines.length - 1;

  let startIndex = 0;
  for (let lineIndex = 0; lineIndex < startLine; lineIndex++) {
    startIndex += fileLines[lineIndex]!.length + 1;
  }
  let endIndex = startIndex;
  for (let lineIndex = startLine; lineIndex < lastLine; lineIndex++) {
    endIndex += fileLines[lineIndex]!.length + 1;
  }
  endIndex += fileLines[lastLine]!.length;

  const replacementLines = reindentReplacementLines({
    replaceLines: prepared.replaceLines,
    searchFirstLine: prepared.searchLines[0]!,
    fileFirstMatchedLine: fileLines[startLine]!,
  });
  return {
    status: 'found',
    startIndex,
    endIndex,
    replacementText: replacementLines.join('\n'),
    strategy: input.strategy,
  };
}
