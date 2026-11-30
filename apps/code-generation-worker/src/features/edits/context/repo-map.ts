/**
 * Builds the repository map: one line per file with its exported names, so the model sees the
 * whole project even when only a few files are shown in full. Used by `EditContextBuilder`.
 */

/**
 * Builds the repository map: one line per file with its exported names, so the model sees the
 * whole project even when only a few files are shown in full. Used by `EditContextBuilder`.
 */
/**
 * Builds the repository map: one line per file with its exported names, so the model sees the
 * whole project even when only a few files are shown in full. Used by `EditContextBuilder`.
 */
/**
 * Builds the repository map: one line per file with its exported names, so the model sees the
 * whole project even when only a few files are shown in full. Used by `EditContextBuilder`.
 */
import type { RevisionFile } from '@repo/shared-types/project-revisions/revision-types';

const EXPORTED_NAME_PATTERN =
  /export\s+(?:default\s+)?(?:async\s+)?(?:function|const|let|class|type|interface|enum)\s+(\w+)/g;

function findExportedNames(content: string): string[] {
  const names: string[] = [];
  for (const match of content.matchAll(EXPORTED_NAME_PATTERN)) {
    const name = match[1];
    if (name && !names.includes(name)) names.push(name);
  }
  return names;
}

/** One line per file, sorted by path: "app/page.tsx — exports: Page" or just "public/robots.txt". */
export function buildRepositoryMapText(files: RevisionFile[]): string {
  const sortedFiles = [...files].sort((left, right) => (left.path < right.path ? -1 : 1));
  const lines: string[] = [];
  for (const file of sortedFiles) {
    const exportedNames = findExportedNames(file.content);
    if (exportedNames.length === 0) {
      lines.push(file.path);
      continue;
    }
    lines.push(`${file.path} — exports: ${exportedNames.join(', ')}`);
  }
  return lines.join('\n');
}
