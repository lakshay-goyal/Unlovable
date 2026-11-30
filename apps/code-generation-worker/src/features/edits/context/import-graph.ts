/**
 * Finds the project files a file imports, so the edit context can include a file's neighbours.
 * Only relative ('./x', '../x') and app-root alias ('@/x') imports are followed; packages are ignored.
 * Used by relevance scoring (spec 07).
 */
/**
 * Finds the project files a file imports, so the edit context can include a file's neighbours.
 * Only relative ('./x', '../x') and app-root alias ('@/x') imports are followed; packages are ignored.
 * Used by relevance scoring (spec 07).
 */
import { posix } from 'node:path';

const IMPORT_PATTERN =
  /(?:import|export)[^'"]*?from\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;
const APP_ROOT_ALIAS_PREFIX = '@/';
const IMPORT_SUFFIXES_TO_TRY = ['', '.tsx', '.ts', '.jsx', '.js', '/index.tsx', '/index.ts'];

/** Turns an import specifier into a path relative to the app root, or null for a package import. */
function resolveSpecifierToAppPath(filePath: string, specifier: string): string | null {
  if (specifier.startsWith(APP_ROOT_ALIAS_PREFIX)) {
    return posix.normalize(specifier.slice(APP_ROOT_ALIAS_PREFIX.length));
  }
  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    return posix.normalize(posix.join(posix.dirname(filePath), specifier));
  }
  return null;
}

function findKnownPathForImport(basePath: string, knownPaths: ReadonlySet<string>): string | null {
  for (const suffix of IMPORT_SUFFIXES_TO_TRY) {
    const candidate = `${basePath}${suffix}`;
    if (knownPaths.has(candidate)) return candidate;
  }
  return null;
}

/** Returns the known project paths that `content` imports, each once, in order of appearance. */
export function findRelativeImportsInFile(input: {
  filePath: string;
  content: string;
  knownPaths: ReadonlySet<string>;
}): string[] {
  const importedPaths: string[] = [];
  for (const match of input.content.matchAll(IMPORT_PATTERN)) {
    const specifier = match[1] ?? match[2] ?? '';
    const basePath = resolveSpecifierToAppPath(input.filePath, specifier);
    if (basePath === null) continue;
    const knownPath = findKnownPathForImport(basePath, input.knownPaths);
    if (knownPath === null || importedPaths.includes(knownPath)) continue;
    importedPaths.push(knownPath);
  }
  return importedPaths;
}
