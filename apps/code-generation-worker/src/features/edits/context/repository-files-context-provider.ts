import { MAXIMUM_SINGLE_EDITABLE_FILE_CHARACTERS } from '@repo/utils/constants/services/code-generation-worker';

/**
 * The one context provider spec 07 ships: picks the most relevant project files and returns each in
 * full while they fit the character budget. A file is never clipped; one that does not fit is skipped.
 * Used by `EditContextBuilder` in the edit and repair processors.
 */

/**
 * The one context provider spec 07 ships: picks the most relevant project files and returns each in
 * full while they fit the character budget. A file is never clipped; one that does not fit is skipped.
 * Used by `EditContextBuilder` in the edit and repair processors.
 */
/**
 * The one context provider spec 07 ships: picks the most relevant project files and returns each in
 * full while they fit the character budget. A file is never clipped; one that does not fit is skipped.
 * Used by `EditContextBuilder` in the edit and repair processors.
 */
/**
 * The one context provider spec 07 ships: picks the most relevant project files and returns each in
 * full while they fit the character budget. A file is never clipped; one that does not fit is skipped.
 * Used by `EditContextBuilder` in the edit and repair processors.
 */
import { ENTRY_FILE_PATHS, scoreFilesByRelevanceToMessage } from './relevance-scoring';
import { buildRepositoryMapText } from './repo-map';

import type {
  ContextSnippet,
  ContextSourceProvider,
  EditContextRequest,
} from '@repo/shared-types/code-generation-worker/features/edits/context/context-source-provider';
import type { RevisionFile } from '@repo/shared-types/project-revisions/revision-types';

const FILES_NEVER_SHOWN_IN_FULL = ['bun.lock', 'package-lock.json', 'yarn.lock', 'pnpm-lock.yaml'];
const REPOSITORY_FILES_SOURCE_NAME = 'repository-files';

function isFileAllowedInFull(file: RevisionFile): boolean {
  if (FILES_NEVER_SHOWN_IN_FULL.includes(file.path)) return false;
  return file.content.length <= MAXIMUM_SINGLE_EDITABLE_FILE_CHARACTERS;
}

/** Focus paths first (in order of first mention, R14), then every other file with a score above 0. */
function listCandidatePathsInOrder(request: EditContextRequest): string[] {
  const scoredFiles = scoreFilesByRelevanceToMessage({
    files: request.files,
    userMessage: request.userMessage,
    focusPaths: request.focusPaths,
  });
  const relevantPaths = scoredFiles
    .filter((scored) => scored.score > 0)
    .map((scored) => scored.path);
  if (relevantPaths.length === 0) {
    return ENTRY_FILE_PATHS.filter((path) => request.files.some((file) => file.path === path));
  }
  const knownFocusPaths = request.focusPaths.filter((path) => relevantPaths.includes(path));
  const otherPaths = relevantPaths.filter((path) => !knownFocusPaths.includes(path));
  return [...knownFocusPaths, ...otherPaths];
}

export class RepositoryFilesContextProvider implements ContextSourceProvider {
  readonly providerName = REPOSITORY_FILES_SOURCE_NAME;

  // eslint-disable-next-line @typescript-eslint/require-await -- Preserve the asynchronous interface and reject synchronous implementation failures.
  async collectContext(request: EditContextRequest): Promise<ContextSnippet[]> {
    const fileByPath = new Map(request.files.map((file) => [file.path, file]));
    const budgetForFiles = request.maxCharacters - buildRepositoryMapText(request.files).length;
    const snippets: ContextSnippet[] = [];
    let usedCharacters = 0;

    for (const path of listCandidatePathsInOrder(request)) {
      const file = fileByPath.get(path);
      if (!file || !isFileAllowedInFull(file)) continue;
      // Never clip: a file that does not fit is skipped and the next one is tried.
      if (usedCharacters + file.content.length > budgetForFiles) continue;
      usedCharacters += file.content.length;
      snippets.push({
        sourceName: REPOSITORY_FILES_SOURCE_NAME,
        title: file.path,
        text: file.content,
        filePath: file.path,
      });
    }
    return snippets;
  }
}
