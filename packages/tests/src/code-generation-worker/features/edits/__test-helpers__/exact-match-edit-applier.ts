/**
 * Test-only stand-in for spec 04's `applyFileEditsToFiles`: exact SEARCH matching only, per-file
 * atomic (one failing block leaves that file untouched), one outcome per path.
 */

/**
 * Test-only stand-in for spec 04's `applyFileEditsToFiles`: exact SEARCH matching only, per-file
 * atomic (one failing block leaves that file untouched), one outcome per path.
 */
/**
 * Test-only stand-in for spec 04's `applyFileEditsToFiles`: exact SEARCH matching only, per-file
 * atomic (one failing block leaves that file untouched), one outcome per path.
 */
/**
 * Test-only stand-in for spec 04's `applyFileEditsToFiles`: exact SEARCH matching only, per-file
 * atomic (one failing block leaves that file untouched), one outcome per path.
 */
import type { FileEdit } from '@repo/shared-types/generated-artifact-xml/artifact-xml-types';
import type {
  ApplyFileEditsResult,
  FileEditOutcome,
  RevisionFile,
} from '@repo/shared-types/project-revisions/revision-types';

type FailureReason = Extract<FileEditOutcome, { status: 'failed' }>['reason'];
type AppliedStrategy = Extract<FileEditOutcome, { status: 'applied' }>['strategy'];

class FileEditFailure extends Error {
  constructor(
    readonly reason: FailureReason,
    readonly failedBlockIndex: number | null
  ) {
    super(reason);
  }
}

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

/** Applies one edit to the current content of its file (null = file does not exist). */
function applyOneEdit(
  currentContent: string | null,
  edit: FileEdit
): { content: string | null; strategy: AppliedStrategy } {
  if (isInvalidPath(edit.path)) throw new FileEditFailure('invalid_path', null);

  if (edit.operation === 'create') {
    if (currentContent !== null) throw new FileEditFailure('file_already_exists', null);
    return { content: edit.content, strategy: 'create' };
  }
  if (edit.operation === 'rewrite') {
    return { content: edit.content, strategy: 'rewrite' };
  }
  if (edit.operation === 'delete') {
    if (currentContent === null) throw new FileEditFailure('file_missing', null);
    return { content: null, strategy: 'delete' };
  }

  if (currentContent === null) throw new FileEditFailure('file_missing', null);
  let content = currentContent;
  edit.blocks.forEach((block, blockIndex) => {
    const occurrences = countOccurrences(content, block.search);
    if (occurrences === 0) throw new FileEditFailure('search_not_found', blockIndex);
    if (occurrences > 1) throw new FileEditFailure('search_ambiguous', blockIndex);
    content = content.replace(block.search, () => block.replace);
  });
  return { content, strategy: 'exact' };
}

export function applyEditsWithExactMatchOnly(input: {
  baseFiles: RevisionFile[];
  edits: FileEdit[];
  fuzzyMinimumSimilarity: number;
}): ApplyFileEditsResult {
  const contentByPath = new Map<string, string>(
    input.baseFiles.map((file) => [file.path, file.content])
  );
  const pathsInOrder: string[] = [];
  for (const edit of input.edits) {
    if (!pathsInOrder.includes(edit.path)) pathsInOrder.push(edit.path);
  }

  const outcomes: FileEditOutcome[] = [];
  for (const path of pathsInOrder) {
    let content: string | null = contentByPath.has(path) ? (contentByPath.get(path) ?? '') : null;
    let strategy: AppliedStrategy = 'exact';
    try {
      for (const edit of input.edits.filter((candidate) => candidate.path === path)) {
        const result = applyOneEdit(content, edit);
        content = result.content;
        strategy = result.strategy;
      }
    } catch (error) {
      if (!(error instanceof FileEditFailure)) throw error;
      outcomes.push({
        path,
        status: 'failed',
        reason: error.reason,
        failedBlockIndex: error.failedBlockIndex,
      });
      continue;
    }
    if (content === null) contentByPath.delete(path);
    else contentByPath.set(path, content);
    outcomes.push({ path, status: 'applied', strategy });
  }

  const files = [...contentByPath.entries()].map(([path, content]) => ({ path, content }));
  const baseContentByPath = new Map(input.baseFiles.map((file) => [file.path, file.content]));
  const allPaths = new Set([...baseContentByPath.keys(), ...contentByPath.keys()]);
  const changedPaths = [...allPaths]
    .filter((path) => baseContentByPath.get(path) !== contentByPath.get(path))
    .sort();
  return { files, outcomes, changedPaths };
}
