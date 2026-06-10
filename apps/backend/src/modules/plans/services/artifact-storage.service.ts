import {
  downloadArtifactXml,
  isS3ArtifactStorageConfigured,
} from '@repo/config/storage';

type ArtifactRecord = {
  artifactXml?: string | null;
  artifactS3Key?: string | null;
};

export function isStoredArtifactReady(record: {
  status?: string | null;
  artifactXml?: string | null;
  artifactS3Key?: string | null;
  files?: unknown;
}) {
  if (record.status !== 'completed') {
    return false;
  }

  if (record.artifactS3Key || record.artifactXml) {
    return true;
  }

  return Array.isArray(record.files) && record.files.length > 0;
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
