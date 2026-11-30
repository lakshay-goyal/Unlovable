// Step 1 of the matching ladder: find the SEARCH text exactly as written.
// It must appear exactly once; a repeat means we cannot know which one the
// model meant, so the match is ambiguous.

/**
 * Counts how often `part` appears in `text`, overlapping hits included
 * ("aa" appears twice in "aaa"). Callers never pass an empty `part`.
 */
// Step 1 of the matching ladder: find the SEARCH text exactly as written.
// It must appear exactly once; a repeat means we cannot know which one the
// model meant, so the match is ambiguous.
/**
 * Counts how often `part` appears in `text`, overlapping hits included
 * ("aa" appears twice in "aaa"). Callers never pass an empty `part`.
 */
// Step 1 of the matching ladder: find the SEARCH text exactly as written.
// It must appear exactly once; a repeat means we cannot know which one the
// model meant, so the match is ambiguous.
/**
 * Counts how often `part` appears in `text`, overlapping hits included
 * ("aa" appears twice in "aaa"). Callers never pass an empty `part`.
 */
// Step 1 of the matching ladder: find the SEARCH text exactly as written.
// It must appear exactly once; a repeat means we cannot know which one the
// model meant, so the match is ambiguous.
/**
 * Counts how often `part` appears in `text`, overlapping hits included
 * ("aa" appears twice in "aaa"). Callers never pass an empty `part`.
 */
import type { BlockMatch } from '@repo/shared-types/project-revisions/search-replace/block-match';

export function countOccurrences(text: string, part: string): number {
  if (part.length === 0) return 0;
  let occurrenceCount = 0;
  let position = text.indexOf(part);
  while (position !== -1) {
    occurrenceCount++;
    // Move by one character, not by part.length, so overlapping hits count.
    position = text.indexOf(part, position + 1);
  }
  return occurrenceCount;
}

export function findExactMatch(input: {
  fileContent: string;
  search: string;
  replace: string;
}): BlockMatch {
  const occurrenceCount = countOccurrences(input.fileContent, input.search);
  if (occurrenceCount === 0) return { status: 'not_found' };
  if (occurrenceCount > 1) return { status: 'ambiguous' };

  const startIndex = input.fileContent.indexOf(input.search);
  return {
    status: 'found',
    startIndex,
    endIndex: startIndex + input.search.length,
    // Inserted by slicing in the caller, never String.replace, so "$&" stays literal.
    replacementText: input.replace,
    strategy: 'exact',
  };
}
