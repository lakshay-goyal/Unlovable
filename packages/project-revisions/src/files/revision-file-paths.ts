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

/** Most file systems (ext4, APFS) cap one path segment at 255 bytes. */
const MAXIMUM_PATH_SEGMENT_BYTES = 255;

/** NUL and other control characters cannot be written to the sandbox and break logs and diffs. */
function hasControlCharacter(text: string): boolean {
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

function assertRevisionFilePathIsAllowed(rawPath: string, normalizedPath: string): void {
  const segments = normalizedPath.split('/');
  const isEmpty = normalizedPath === '';
  const isAbsolute = normalizedPath.startsWith('/');
  const climbsToParent = segments.includes('..');
  const containsControlCharacter = hasControlCharacter(normalizedPath);
  const hasOverlongSegment = segments.some(
    (segment) => Buffer.byteLength(segment, 'utf8') > MAXIMUM_PATH_SEGMENT_BYTES
  );
  if (isEmpty || isAbsolute || climbsToParent || containsControlCharacter || hasOverlongSegment) {
    throw new InvalidRevisionFilePathError(
      `The file path "${JSON.stringify(rawPath).slice(1, -1)}" is not allowed in a revision.`
    );
  }
}

/** `src/a` as a file and `src/a/b.ts` need `src/a` to be a file and a folder at once. */
function assertNoFileIsAlsoAFolder(sortedPaths: string[]): void {
  const paths = new Set(sortedPaths);
  for (const path of sortedPaths) {
    const segments = path.split('/');
    for (let length = 1; length < segments.length; length += 1) {
      const folder = segments.slice(0, length).join('/');
      if (paths.has(folder)) {
        throw new InvalidRevisionFilePathError(
          `The file path "${folder}" is also used as a folder by "${path}".`
        );
      }
    }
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
  assertNoFileIsAlsoAFolder(sortedPaths);
  return sortedPaths.map((path) => ({ path, content: contentByPath.get(path) ?? '' }));
}
