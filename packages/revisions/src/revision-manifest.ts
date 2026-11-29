/**
 * The manifest is a small JSON index of a revision: every file with its sha256,
 * size in bytes and language. Comparing two manifests tells which files changed
 * without downloading either snapshot.
 */
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { RevisionFile, RevisionManifest } from '@repo/types/revisions/revision-types';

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

/** Shape of a manifest read back from storage; anything else is a corrupt revision. */
export const revisionManifestSchema = z.object({
  schema: z.literal('unlovable/manifest@1'),
  projectId: z.string().min(1),
  revisionId: z.string().min(1),
  files: z.array(
    z.object({
      path: z.string().min(1),
      sha256: z.string().regex(/^[0-9a-f]{64}$/),
      bytes: z.number().int().nonnegative(),
      language: z.string(),
    })
  ),
}) satisfies z.ZodType<RevisionManifest>;
