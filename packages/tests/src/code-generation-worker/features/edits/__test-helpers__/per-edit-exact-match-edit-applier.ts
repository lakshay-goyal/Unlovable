/**
 * Test-only stand-in for spec 04's `applyFileEditsToFiles` with its real outcome contract: one
 * outcome per edit, in edit order; a later edit sees earlier results; a failed edit leaves its file
 * as it was before that edit (earlier edits of the same file stay applied). Exact SEARCH matching only.
 */

/**
 * Test-only stand-in for spec 04's `applyFileEditsToFiles` with its real outcome contract: one
 * outcome per edit, in edit order; a later edit sees earlier results; a failed edit leaves its file
 * as it was before that edit (earlier edits of the same file stay applied). Exact SEARCH matching only.
 */
/**
 * Test-only stand-in for spec 04's `applyFileEditsToFiles` with its real outcome contract: one
 * outcome per edit, in edit order; a later edit sees earlier results; a failed edit leaves its file
 * as it was before that edit (earlier edits of the same file stay applied). Exact SEARCH matching only.
 */
/**
 * Test-only stand-in for spec 04's `applyFileEditsToFiles` with its real outcome contract: one
 * outcome per edit, in edit order; a later edit sees earlier results; a failed edit leaves its file
 * as it was before that edit (earlier edits of the same file stay applied). Exact SEARCH matching only.
 */
import type { FileEdit } from '@repo/shared-types/generated-artifact-xml/artifact-xml-types';
import type {
  ApplyFileEditsResult,
  FileEditOutcome,
  RevisionFile,
} from '@repo/shared-types/project-revisions/revision-types';

function isInvalidPath(path: string): boolean {
  return path.trim() === '' || path.startsWith('/') || path.split('/').includes('..');
}

function countOccurrences(text: string, search: string): number {
  if (search === '') return 0;
  let count = 0;
  let offset = text.indexOf(search);
  while (offset !== -1) {
    count += 1;
    offset = text.indexOf(search, offset + search.length);
  }
  return count;
}

function applyOneEdit(contentByPath: Map<string, string>, edit: FileEdit): FileEditOutcome {
  const path = edit.path;
  const failed = (
    reason: Extract<FileEditOutcome, { status: 'failed' }>['reason'],
    failedBlockIndex: number | null = null
  ): FileEditOutcome => ({ path, status: 'failed', reason, failedBlockIndex });

  if (isInvalidPath(path)) return failed('invalid_path');
  const currentContent = contentByPath.get(path) ?? null;

  if (edit.operation === 'create') {
    if (currentContent !== null) return failed('file_already_exists');
    contentByPath.set(path, edit.content);
    return { path, status: 'applied', strategy: 'create' };
  }
  if (edit.operation === 'rewrite') {
    contentByPath.set(path, edit.content);
    return { path, status: 'applied', strategy: 'rewrite' };
  }
  if (edit.operation === 'delete') {
    if (currentContent === null) return failed('file_missing');
    contentByPath.delete(path);
    return { path, status: 'applied', strategy: 'delete' };
  }

  if (currentContent === null) return failed('file_missing');
  let content = currentContent;
  for (const [blockIndex, block] of edit.blocks.entries()) {
    const occurrences = countOccurrences(content, block.search);
    if (occurrences === 0) return failed('search_not_found', blockIndex);
    if (occurrences > 1) return failed('search_ambiguous', blockIndex);
    content = content.replace(block.search, () => block.replace);
  }
  contentByPath.set(path, content);
  return { path, status: 'applied', strategy: 'exact' };
}

export function applyEachEditWithExactMatchOnly(input: {
  baseFiles: RevisionFile[];
  edits: FileEdit[];
  fuzzyMinimumSimilarity: number;
}): ApplyFileEditsResult {
  const contentByPath = new Map(input.baseFiles.map((file) => [file.path, file.content]));
  const outcomes = input.edits.map((edit) => applyOneEdit(contentByPath, edit));

  const files = [...contentByPath.keys()]
    .sort()
    .map((path) => ({ path, content: contentByPath.get(path)! }));
  const baseContentByPath = new Map(input.baseFiles.map((file) => [file.path, file.content]));
  const allPaths = new Set([...baseContentByPath.keys(), ...contentByPath.keys()]);
  const changedPaths = [...allPaths]
    .filter((path) => baseContentByPath.get(path) !== contentByPath.get(path))
    .sort();
  return { files, outcomes, changedPaths };
}
