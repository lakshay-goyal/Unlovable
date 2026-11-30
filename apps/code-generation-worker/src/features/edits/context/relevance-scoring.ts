import {
  PATH_MENTION_SCORE,
  SHARED_WORD_SCORE,
  SHARED_WORD_SCORE_CAP,
  ENTRY_FILE_SCORE,
  IMPORT_NEIGHBOUR_SCORE,
  FOCUS_PATH_SCORE,
  TOP_FILES_FOR_NEIGHBOUR_BONUS,
  MINIMUM_MESSAGE_WORD_LENGTH,
  MINIMUM_BASENAME_MENTION_LENGTH,
} from '@repo/utils/constants/services/code-generation-worker';

/**
 * Scores every project file by how relevant it is to the user's request, without embeddings:
 * path mentions, shared words, entry files, focus paths and import neighbours (spec 07, R5/R14).
 * Used by `RepositoryFilesContextProvider` to decide which files go into the prompt in full.
 */

/**
 * Scores every project file by how relevant it is to the user's request, without embeddings:
 * path mentions, shared words, entry files, focus paths and import neighbours (spec 07, R5/R14).
 * Used by `RepositoryFilesContextProvider` to decide which files go into the prompt in full.
 */
/**
 * Scores every project file by how relevant it is to the user's request, without embeddings:
 * path mentions, shared words, entry files, focus paths and import neighbours (spec 07, R5/R14).
 * Used by `RepositoryFilesContextProvider` to decide which files go into the prompt in full.
 */
/**
 * Scores every project file by how relevant it is to the user's request, without embeddings:
 * path mentions, shared words, entry files, focus paths and import neighbours (spec 07, R5/R14).
 * Used by `RepositoryFilesContextProvider` to decide which files go into the prompt in full.
 */
import { findRelativeImportsInFile } from './import-graph';

import type { ScoredFile } from '@repo/shared-types/code-generation-worker/features/edits/context/relevance-scoring';
import type { RevisionFile } from '@repo/shared-types/project-revisions/revision-types';

export { SHARED_WORD_SCORE_CAP } from '@repo/utils/constants/services/code-generation-worker';
export { ENTRY_FILE_SCORE } from '@repo/utils/constants/services/code-generation-worker';
export { IMPORT_NEIGHBOUR_SCORE } from '@repo/utils/constants/services/code-generation-worker';
export { FOCUS_PATH_SCORE } from '@repo/utils/constants/services/code-generation-worker';

export const ENTRY_FILE_PATHS = ['app/page.tsx', 'app/layout.tsx', 'src/App.tsx', 'src/main.tsx'];
const COMMON_ENGLISH_STOPWORDS: ReadonlySet<string> = new Set([
  'the',
  'and',
  'for',
  'with',
  'make',
  'add',
  'change',
  'please',
  'can',
  'you',
  'this',
  'that',
  'into',
  'from',
  'page',
  'should',
  'would',
  'like',
  'want',
  'are',
  'was',
  'not',
  'but',
  'all',
  'its',
  'our',
  'your',
  'have',
  'has',
  'more',
  'some',
  'just',
  'also',
  'then',
  'there',
  'when',
  'what',
  'how',
  'use',
  'using',
  'need',
  'could',
  'let',
  'get',
  'set',
  'new',
  'very',
  'too',
]);

const WORD_SEPARATOR_PATTERN = /[^a-z0-9]+/;

function splitIntoLowercaseWords(text: string): string[] {
  return text.toLowerCase().split(WORD_SEPARATOR_PATTERN);
}

/** Lowercase, unique words of at least three characters that are not common English stopwords. */
export function extractMeaningfulWordsFromMessage(message: string): string[] {
  const words: string[] = [];
  for (const word of splitIntoLowercaseWords(message)) {
    if (word.length < MINIMUM_MESSAGE_WORD_LENGTH) continue;
    if (COMMON_ENGLISH_STOPWORDS.has(word) || words.includes(word)) continue;
    words.push(word);
  }
  return words;
}

function isFileMentionedInMessage(path: string, lowercaseMessage: string): boolean {
  if (lowercaseMessage === '') return false;
  const lowercasePath = path.toLowerCase();
  const basename = lowercasePath.slice(lowercasePath.lastIndexOf('/') + 1);
  const dotIndex = basename.lastIndexOf('.');
  const basenameWithoutExtension = dotIndex > 0 ? basename.slice(0, dotIndex) : basename;
  if (lowercaseMessage.includes(lowercasePath) || lowercaseMessage.includes(basename)) return true;
  return (
    basenameWithoutExtension.length >= MINIMUM_BASENAME_MENTION_LENGTH &&
    lowercaseMessage.includes(basenameWithoutExtension)
  );
}

function countSharedWords(file: RevisionFile, messageWords: string[]): number {
  const fileWords = new Set(splitIntoLowercaseWords(`${file.path} ${file.content}`));
  let sharedWordCount = 0;
  for (const word of messageWords) {
    if (fileWords.has(word)) sharedWordCount += 1;
  }
  return sharedWordCount;
}

/** Score from the file alone: focus path, mention, shared words and entry-file bonuses. */
function scoreOneFile(input: {
  file: RevisionFile;
  lowercaseMessage: string;
  messageWords: string[];
  focusPaths: string[];
}): ScoredFile {
  const scored: ScoredFile = { path: input.file.path, score: 0, reasons: [] };
  if (input.focusPaths.includes(input.file.path)) {
    scored.score += FOCUS_PATH_SCORE;
    scored.reasons.push('named in the error output');
  }
  if (isFileMentionedInMessage(input.file.path, input.lowercaseMessage)) {
    scored.score += PATH_MENTION_SCORE;
    scored.reasons.push('mentioned in the request');
  }
  const sharedWordCount = countSharedWords(input.file, input.messageWords);
  if (sharedWordCount > 0) {
    scored.score += Math.min(sharedWordCount * SHARED_WORD_SCORE, SHARED_WORD_SCORE_CAP);
    scored.reasons.push(`shares ${sharedWordCount} words with the request`);
  }
  if (ENTRY_FILE_PATHS.includes(input.file.path)) {
    scored.score += ENTRY_FILE_SCORE;
    scored.reasons.push('is an entry file of the app');
  }
  return scored;
}

/** Paths that import, or are imported by, any of `centrePaths`. */
function findImportNeighbours(files: RevisionFile[], centrePaths: string[]): Set<string> {
  const knownPaths = new Set(files.map((file) => file.path));
  const neighbours = new Set<string>();
  for (const file of files) {
    const imports = findRelativeImportsInFile({
      filePath: file.path,
      content: file.content,
      knownPaths,
    });
    const isCentre = centrePaths.includes(file.path);
    for (const importedPath of imports) {
      if (isCentre) neighbours.add(importedPath);
      if (centrePaths.includes(importedPath)) neighbours.add(file.path);
    }
  }
  return neighbours;
}

function compareByScoreThenPath(left: ScoredFile, right: ScoredFile): number {
  if (left.score !== right.score) return right.score - left.score;
  if (left.path === right.path) return 0;
  return left.path < right.path ? -1 : 1;
}

/** Every file with its score and reasons, sorted by score (highest first), then path. */
export function scoreFilesByRelevanceToMessage(input: {
  files: RevisionFile[];
  userMessage: string;
  focusPaths: string[];
}): ScoredFile[] {
  // Step 1: score each file on its own.
  const lowercaseMessage = input.userMessage.toLowerCase();
  const messageWords = extractMeaningfulWordsFromMessage(input.userMessage);
  const scoredFiles = input.files.map((file) =>
    scoreOneFile({ file, lowercaseMessage, messageWords, focusPaths: input.focusPaths })
  );

  // Step 2: the top files (plus every focus path) lend a bonus to their import neighbours, once each.
  const topPaths = [...scoredFiles]
    .sort(compareByScoreThenPath)
    .filter((scored) => scored.score > 0)
    .slice(0, TOP_FILES_FOR_NEIGHBOUR_BONUS)
    .map((scored) => scored.path);
  const centrePaths = [...new Set([...topPaths, ...input.focusPaths])];
  const neighbours = findImportNeighbours(input.files, centrePaths);
  for (const scored of scoredFiles) {
    if (!neighbours.has(scored.path)) continue;
    scored.score += IMPORT_NEIGHBOUR_SCORE;
    scored.reasons.push('imports or is imported by a relevant file');
  }

  return scoredFiles.sort(compareByScoreThenPath);
}
