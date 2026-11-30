/**
 * Cleans up the file list of a revision before it is stored (spec 03 R1):
 * one spelling per path, no duplicates, a fixed order, and no path that could
 * point outside the app folder.
 */
/**
 * Cleans up the file list of a revision before it is stored (spec 03 R1):
 * one spelling per path, no duplicates, a fixed order, and no path that could
 * point outside the app folder.
 */
import { InvalidRevisionFilePathError } from '../revision-types';

import type { RevisionFile } from '@repo/shared-types/project-revisions/revision-types';

/**
 * `.\src\a.ts`, `./src/a.ts`, `src/./a.ts`, `src//a.ts` and `src/a.ts/` all become
 * `src/a.ts`. An absolute path is returned as is so the check below rejects it.
 */
function normalizeRevisionFilePath(rawPath: string): string {
  const slashed = rawPath.replaceAll('\\', '/');
  if (slashed.startsWith('/')) return slashed;
  return slashed
    .split('/')
    .filter((segment) => segment !== '' && segment !== '.')
    .join('/');
}

function assertRevisionFilePathIsAllowed(rawPath: string, normalizedPath: string): void {
  const isEmpty = normalizedPath === '';
  const isAbsolute = normalizedPath.startsWith('/');
  const climbsToParent = normalizedPath.split('/').includes('..');
  if (isEmpty || isAbsolute || climbsToParent) {
    throw new InvalidRevisionFilePathError(
      `The file path "${rawPath}" is not allowed in a revision.`
    );
  }
}

/** Duplicates keep the last copy; files are sorted by code unit so every machine agrees. */
export function normalizeAndValidateRevisionFiles(files: RevisionFile[]): RevisionFile[] {
  const contentByPath = new Map<string, string>();
  for (const file of files) {
    const normalizedPath = normalizeRevisionFilePath(file.path);
    assertRevisionFilePathIsAllowed(file.path, normalizedPath);
    contentByPath.set(normalizedPath, file.content);
  }

  const sortedPaths = [...contentByPath.keys()].sort();
  return sortedPaths.map((path) => ({ path, content: contentByPath.get(path) ?? '' }));
}
