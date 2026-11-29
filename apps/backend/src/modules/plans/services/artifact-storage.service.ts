import {
  downloadArtifactXml,
  isS3ArtifactStorageConfigured,
} from '@repo/service-integrations/storage';

import type { ArtifactRecord } from '@repo/shared-types/backend/modules/plans/services/artifact-storage.service';

/**
 * A completed generation whose code can be shown or restored: it has a project (code lives in
 * revisions), an S3 key, legacy XML or legacy files. History rows pass the hasArtifactXml/hasFiles
 * flags instead of the bodies.
 */
export function isStoredArtifactReady(record: {
  status?: string | null;
  projectId?: string | null;
  artifactS3Key?: string | null;
  artifactXml?: string | null;
  hasArtifactXml?: boolean;
  files?: unknown;
  hasFiles?: boolean;
}) {
  if (record.status !== 'completed') {
    return false;
  }

  if (record.projectId || record.artifactS3Key || record.artifactXml || record.hasArtifactXml) {
    return true;
  }

  return record.hasFiles === true || (Array.isArray(record.files) && record.files.length > 0);
}

export async function hydrateCodeGenerationArtifact<
  TRecord extends ArtifactRecord | null | undefined,
>(record: TRecord): Promise<TRecord> {
  if (!record) {
    return record;
  }

  if (record.artifactS3Key && isS3ArtifactStorageConfigured()) {
    try {
      const artifactXml = await downloadArtifactXml(record.artifactS3Key);

      return {
        ...record,
        artifactXml,
      };
    } catch (error) {
      if (record.artifactXml) {
        return record;
      }

      throw error;
    }
  }

  return record;
}
