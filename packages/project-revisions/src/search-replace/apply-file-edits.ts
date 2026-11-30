// Applies a model's parsed edits (create, rewrite, delete, patch) to a file set.
// Pure and synchronous: no I/O, no model calls. Edits run in the given order,
// each file is all-or-nothing, and the result says which edits failed and why
// so the codegen worker (spec 07) can ask the model to correct itself.

// Applies a model's parsed edits (create, rewrite, delete, patch) to a file set.
// Pure and synchronous: no I/O, no model calls. Edits run in the given order,
// each file is all-or-nothing, and the result says which edits failed and why
// so the codegen worker (spec 07) can ask the model to correct itself.
// Applies a model's parsed edits (create, rewrite, delete, patch) to a file set.
// Pure and synchronous: no I/O, no model calls. Edits run in the given order,
// each file is all-or-nothing, and the result says which edits failed and why
// so the codegen worker (spec 07) can ask the model to correct itself.
// Applies a model's parsed edits (create, rewrite, delete, patch) to a file set.
// Pure and synchronous: no I/O, no model calls. Edits run in the given order,
// each file is all-or-nothing, and the result says which edits failed and why
// so the codegen worker (spec 07) can ask the model to correct itself.
import { applyPatchEditToFileContent } from './apply-patch-edit-to-file';
import { normalizeEditFilePath } from './edit-file-paths';

import type { FileEdit } from '@repo/shared-types/generated-artifact-xml/artifact-xml-types';
import type {
  ApplyFileEditsResult,
  FileEditOutcome,
  RevisionFile,
} from '@repo/shared-types/project-revisions/revision-types';

function convertWindowsLineEndings(text: string): string {
  return text.replace(/\r\n/g, '\n');
}

/** Applies one edit to `currentFilesByPath` (changing it in place) and returns its outcome. */
function applyOneEdit(input: {
  currentFilesByPath: Map<string, string>;
  edit: FileEdit;
  path: string;
  fuzzyMinimumSimilarity: number;
}): FileEditOutcome {
  const { currentFilesByPath, edit, path } = input;
  const currentContent = currentFilesByPath.get(path);

  switch (edit.operation) {
    case 'create': {
      if (currentContent !== undefined) {
        return { path, status: 'failed', reason: 'file_already_exists', failedBlockIndex: null };
      }
      currentFilesByPath.set(path, convertWindowsLineEndings(edit.content));
      return { path, status: 'applied', strategy: 'create' };
    }
    case 'rewrite': {
      currentFilesByPath.set(path, convertWindowsLineEndings(edit.content));
      return { path, status: 'applied', strategy: 'rewrite' };
    }
    case 'delete': {
      if (currentContent === undefined) {
        return { path, status: 'failed', reason: 'file_missing', failedBlockIndex: null };
      }
      currentFilesByPath.delete(path);
      return { path, status: 'applied', strategy: 'delete' };
    }
    case 'patch': {
      if (currentContent === undefined) {
        return { path, status: 'failed', reason: 'file_missing', failedBlockIndex: null };
      }
      const blocks = edit.blocks.map((block) => ({
        search: convertWindowsLineEndings(block.search),
        replace: convertWindowsLineEndings(block.replace),
      }));
      const patchResult = applyPatchEditToFileContent({
        fileContent: currentContent,
        blocks,
        fuzzyMinimumSimilarity: input.fuzzyMinimumSimilarity,
      });
      if (patchResult.status === 'failed') {
        return {
          path,
          status: 'failed',
          reason: patchResult.reason,
          failedBlockIndex: patchResult.failedBlockIndex,
        };
      }
      currentFilesByPath.set(path, patchResult.content);
      return { path, status: 'applied', strategy: patchResult.strategy };
    }
  }
}

/** Paths whose final content differs from the base, or that exist on one side only. */
function listChangedPaths(input: {
  baseContentByPath: Map<string, string>;
  currentFilesByPath: Map<string, string>;
}): string[] {
  const allPaths = new Set([...input.baseContentByPath.keys(), ...input.currentFilesByPath.keys()]);
  const changedPaths: string[] = [];
  for (const path of allPaths) {
    if (input.baseContentByPath.get(path) !== input.currentFilesByPath.get(path)) {
      changedPaths.push(path);
    }
  }
  return changedPaths.sort();
}

export function applyFileEditsToFiles(input: {
  baseFiles: RevisionFile[];
  edits: FileEdit[];
  fuzzyMinimumSimilarity: number;
}): ApplyFileEditsResult {
  // Step 1: index the base files by clean path, with Windows line endings turned into LF.
  const currentFilesByPath = new Map<string, string>();
  for (const file of input.baseFiles) {
    const path = normalizeEditFilePath(file.path) ?? file.path;
    currentFilesByPath.set(path, convertWindowsLineEndings(file.content));
  }
  const baseContentByPath = new Map(currentFilesByPath);

  // Step 2: apply each edit in order; a later edit sees earlier results.
  const outcomes: FileEditOutcome[] = [];
  for (const edit of input.edits) {
    const path = normalizeEditFilePath(edit.path);
    if (path === null) {
      outcomes.push({
        path: edit.path,
        status: 'failed',
        reason: 'invalid_path',
        failedBlockIndex: null,
      });
      continue;
    }
    outcomes.push(
      applyOneEdit({
        currentFilesByPath,
        edit,
        path,
        fuzzyMinimumSimilarity: input.fuzzyMinimumSimilarity,
      })
    );
  }

  // Step 3: return files sorted by path and only the paths that really changed.
  const sortedPaths = [...currentFilesByPath.keys()].sort();
  const files: RevisionFile[] = [];
  for (const path of sortedPaths) {
    files.push({ path, content: currentFilesByPath.get(path)! });
  }
  return {
    files,
    outcomes,
    changedPaths: listChangedPaths({ baseContentByPath, currentFilesByPath }),
  };
}
