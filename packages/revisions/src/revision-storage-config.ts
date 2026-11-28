import path from 'node:path';

export type RevisionStorageDriver = 's3' | 'local';

export type RevisionStorageConfiguration = {
  driver: RevisionStorageDriver;
  s3Bucket: string | null;
  s3Prefix: string;
  awsRegion: string;
  localDirectory: string;
};

function readNonEmpty(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/** Where revision snapshots live: S3 when a bucket is configured, else a local folder. */
export function readRevisionStorageConfiguration(
  environment: Record<string, string | undefined> = process.env
): RevisionStorageConfiguration {
  const s3Bucket =
    readNonEmpty(environment.S3_ARTIFACT_BUCKET) ?? readNonEmpty(environment.AWS_S3_BUCKET);
  const explicitDriver = readNonEmpty(environment.REVISION_STORAGE_DRIVER);

  if (explicitDriver !== null && explicitDriver !== 's3' && explicitDriver !== 'local') {
    throw new Error(
      `REVISION_STORAGE_DRIVER must be "s3" or "local"; received "${explicitDriver}".`
    );
  }

  if (explicitDriver === 's3' && s3Bucket === null) {
    throw new Error(
      'REVISION_STORAGE_DRIVER is "s3" but neither S3_ARTIFACT_BUCKET nor AWS_S3_BUCKET is set.'
    );
  }

  return {
    driver: explicitDriver ?? (s3Bucket ? 's3' : 'local'),
    s3Bucket,
    s3Prefix: readNonEmpty(environment.REVISION_S3_PREFIX) ?? 'projects',
    awsRegion:
      readNonEmpty(environment.AWS_REGION) ??
      readNonEmpty(environment.AWS_DEFAULT_REGION) ??
      'us-east-1',
    localDirectory:
      readNonEmpty(environment.LOCAL_REVISION_STORAGE_DIR) ??
      path.resolve(process.cwd(), '../../.data/revisions'),
  };
}
