/**
 * Works out which files a preview sandbox must write or delete to move from the revision it
 * shows to the target revision, and fingerprints package.json so install runs only when it changed.
 */
/**
 * Works out which files a preview sandbox must write or delete to move from the revision it
 * shows to the target revision, and fingerprints package.json so install runs only when it changed.
 */
import { createHash } from 'node:crypto';

import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';

import { sanitizeGeneratedFilePath } from '../../code-generation/sandbox/starter-files';

import type { PreviewFileChanges } from '@repo/shared-types/code-generation-worker/features/preview/sandbox/preview-file-sync';
import type { RevisionFile } from '@repo/shared-types/project-revisions/revision-types';

/** Sanitised path → content; unsafe paths are dropped and logged. */
function mapFilesBySafePath(files: RevisionFile[]): Map<string, string> {
  const filesBySafePath = new Map<string, string>();
  for (const file of files) {
    const safePath = sanitizeGeneratedFilePath(file.path);
    if (safePath === null) {
      logGenerationPipelineEvent('warn', 'codegen.preview.file_sync.unsafe_path_skipped', {
        pathLength: file.path.length,
      });
      continue;
    }
    filesBySafePath.set(safePath, file.content);
  }
  return filesBySafePath;
}

export function calculatePreviewFileChanges(input: {
  previousFiles: RevisionFile[] | null;
  targetFiles: RevisionFile[];
  appDirectory: string;
}): PreviewFileChanges {
  // Step 1: both sides use sanitised paths, so `./src/a.ts` and `src/a.ts` are the same file.
  const previousFilesByPath = mapFilesBySafePath(input.previousFiles ?? []);
  const targetFilesByPath = mapFilesBySafePath(input.targetFiles);
  const changes: PreviewFileChanges = { filesToWrite: [], pathsToDelete: [] };

  // Step 2: write new files and files whose content changed.
  for (const [safePath, content] of targetFilesByPath) {
    if (previousFilesByPath.get(safePath) === content) continue;
    changes.filesToWrite.push({ path: `${input.appDirectory}/${safePath}`, content });
  }

  // Step 3: delete files the target revision no longer has.
  for (const safePath of previousFilesByPath.keys()) {
    if (targetFilesByPath.has(safePath)) continue;
    changes.pathsToDelete.push(`${input.appDirectory}/${safePath}`);
  }
  return changes;
}

/** True when a root config file (vite.config.ts, tsconfig.json, .env, …) is written or deleted. */
export function hasBuildConfigChange(changes: PreviewFileChanges, appDirectory: string): boolean {
  const changedPaths = [...changes.filesToWrite.map((file) => file.path), ...changes.pathsToDelete];
  return changedPaths.some((path) =>
    /^(?:[\w-]+\.config\.[cm]?[jt]s|tsconfig[\w.-]*\.json|\.env[\w.-]*)$/.test(
      path.slice(appDirectory.length + 1)
    )
  );
}

/** sha256 hex of the root package.json, or null when the revision has none. */
export function calculatePackageJsonSha256(files: RevisionFile[]): string | null {
  for (const file of files) {
    if (sanitizeGeneratedFilePath(file.path) !== 'package.json') continue;
    return createHash('sha256').update(file.content).digest('hex');
  }
  return null;
}
