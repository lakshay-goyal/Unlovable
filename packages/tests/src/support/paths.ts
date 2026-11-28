import path from 'node:path';

/** Absolute path of the monorepo root (tests live in packages/tests/src/...). */
export const repositoryRoot = path.resolve(import.meta.dir, '../../../..');

/** Absolute path of a workspace, e.g. `workspaceDirectory('apps/backend')`. */
export function workspaceDirectory(relativeToRoot: string): string {
  return path.join(repositoryRoot, relativeToRoot);
}
