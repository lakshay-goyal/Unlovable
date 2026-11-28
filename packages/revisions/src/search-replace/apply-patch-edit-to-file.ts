// Applies every SEARCH/REPLACE block of one `patch` edit to one file's content.
// Blocks run in order (a later block sees earlier results). The file is
// all-or-nothing: if any block fails, the caller keeps the original content.
import type { EditMatchStrategy } from '../revision-types';
import type { SearchReplaceBlock } from '@repo/artifact-xml';

import type { BlockMatch } from './block-match';
import { findExactMatch } from './exact-matcher';
import { findFuzzyMatch } from './fuzzy-matcher';
import { findWhitespaceTolerantMatch } from './whitespace-tolerant-matcher';

export type PatchEditResult =
  | { status: 'applied'; content: string; strategy: EditMatchStrategy }
  | {
      status: 'failed';
      reason: 'search_not_found' | 'search_ambiguous';
      failedBlockIndex: number;
    };

const STRATEGY_STRENGTH_ORDER: EditMatchStrategy[] = ['exact', 'whitespace', 'fuzzy'];

/** Returns the weaker of two strategies (exact < whitespace < fuzzy). */
function chooseWeakerStrategy(
  first: EditMatchStrategy,
  second: EditMatchStrategy
): EditMatchStrategy {
  const firstRank = STRATEGY_STRENGTH_ORDER.indexOf(first);
  const secondRank = STRATEGY_STRENGTH_ORDER.indexOf(second);
  return firstRank >= secondRank ? first : second;
}

function findBlockMatch(input: {
  fileContent: string;
  block: SearchReplaceBlock;
  fuzzyMinimumSimilarity: number;
}): BlockMatch {
  const { fileContent, block } = input;
  // Step 1: the SEARCH text exactly as written.
  const exactMatch = findExactMatch({ fileContent, ...block });
  if (exactMatch.status !== 'not_found') return exactMatch;

  // Step 2: the model may have changed indentation; compare trimmed lines.
  const whitespaceMatch = findWhitespaceTolerantMatch({ fileContent, ...block });
  if (whitespaceMatch.status !== 'not_found') return whitespaceMatch;

  // Step 3: the model may have misspelled something; pick the clearly most similar lines.
  return findFuzzyMatch({ fileContent, ...block, minimumSimilarity: input.fuzzyMinimumSimilarity });
}

export function applyPatchEditToFileContent(input: {
  fileContent: string;
  blocks: SearchReplaceBlock[];
  fuzzyMinimumSimilarity: number;
}): PatchEditResult {
  let workingContent = input.fileContent;
  let weakestStrategy: EditMatchStrategy = 'exact';

  for (let blockIndex = 0; blockIndex < input.blocks.length; blockIndex++) {
    const block = input.blocks[blockIndex]!;
    if (block.search.trim().length === 0) {
      return { status: 'failed', reason: 'search_not_found', failedBlockIndex: blockIndex };
    }

    const match = findBlockMatch({
      fileContent: workingContent,
      block,
      fuzzyMinimumSimilarity: input.fuzzyMinimumSimilarity,
    });
    if (match.status === 'ambiguous') {
      return { status: 'failed', reason: 'search_ambiguous', failedBlockIndex: blockIndex };
    }
    if (match.status === 'not_found') {
      return { status: 'failed', reason: 'search_not_found', failedBlockIndex: blockIndex };
    }

    workingContent =
      workingContent.slice(0, match.startIndex) +
      match.replacementText +
      workingContent.slice(match.endIndex);
    weakestStrategy = chooseWeakerStrategy(weakestStrategy, match.strategy);
  }

  return { status: 'applied', content: workingContent, strategy: weakestStrategy };
}
