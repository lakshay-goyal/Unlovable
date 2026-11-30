// Cleans up a file path written by the model before the edit engine uses it.
// A model may write `./src/a.ts` or `src\a.ts`; both mean `src/a.ts`.
// Paths that could escape the project (absolute, `..`) or name nothing are
// rejected with `null`, and the engine reports them as `invalid_path`.
// Mirrors spec 03's path rules but lives here (see spec 04 § Decisions).
// Cleans up a file path written by the model before the edit engine uses it.
// A model may write `./src/a.ts` or `src\a.ts`; both mean `src/a.ts`.
// Paths that could escape the project (absolute, `..`) or name nothing are
// rejected with `null`, and the engine reports them as `invalid_path`.
// Mirrors spec 03's path rules but lives here (see spec 04 § Decisions).
// Cleans up a file path written by the model before the edit engine uses it.
// A model may write `./src/a.ts` or `src\a.ts`; both mean `src/a.ts`.
// Paths that could escape the project (absolute, `..`) or name nothing are
// rejected with `null`, and the engine reports them as `invalid_path`.
// Mirrors spec 03's path rules but lives here (see spec 04 § Decisions).
// Cleans up a file path written by the model before the edit engine uses it.
// A model may write `./src/a.ts` or `src\a.ts`; both mean `src/a.ts`.
// Paths that could escape the project (absolute, `..`) or name nothing are
// rejected with `null`, and the engine reports them as `invalid_path`.
// Mirrors spec 03's path rules but lives here (see spec 04 § Decisions).
import { posix } from 'node:path';

const LEADING_CURRENT_FOLDER = './';

/** Returns the normalized path, or null when the path is not safe to use. */
export function normalizeEditFilePath(path: string): string | null {
  // Step 1: Windows separators become forward slashes.
  let cleanedPath = path.split('\\').join('/');

  // Step 2: drop every leading "./".
  while (cleanedPath.startsWith(LEADING_CURRENT_FOLDER)) {
    cleanedPath = cleanedPath.slice(LEADING_CURRENT_FOLDER.length);
  }
  if (cleanedPath.length === 0) return null;

  // Step 3: resolve "a/../b" style segments.
  const normalizedPath = posix.normalize(cleanedPath);

  // Step 4: reject paths that name nothing, start at the root, or leave the project.
  if (normalizedPath === '.' || normalizedPath === '..') return null;
  if (normalizedPath.startsWith('/')) return null;
  if (normalizedPath.startsWith('../') || normalizedPath.includes('/../')) return null;
  return normalizedPath;
}
