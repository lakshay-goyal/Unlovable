import { createHash } from 'node:crypto';

import type {
  RevisionFile,
  RevisionManifest,
} from '@repo/shared-types/project-revisions/revision-types';

export { revisionManifestSchema } from '@repo/validation-schemas/revisions/revision-manifest';
/**
 * The manifest is a small JSON index of a revision: every file with its sha256,
 * size in bytes and language. Comparing two manifests tells which files changed
 * without downloading either snapshot.
 */

export function calculateSha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export function buildRevisionManifest(input: {
  projectId: string;
  revisionId: string;
  files: RevisionFile[];
  getLanguage(path: string): string;
}): RevisionManifest {
  return {
    schema: 'unlovable/manifest@1',
    projectId: input.projectId,
    revisionId: input.revisionId,
    files: input.files.map((file) => ({
      path: file.path,
      sha256: calculateSha256Hex(file.content),
      bytes: Buffer.byteLength(file.content, 'utf8'),
      language: input.getLanguage(file.path),
    })),
  };
}
