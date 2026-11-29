import { z } from 'zod';

import type { RevisionManifest } from '@repo/shared-types/project-revisions/revision-types';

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
