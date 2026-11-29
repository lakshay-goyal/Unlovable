import { describe, expect, test } from 'bun:test';

import { createBlobStorageFromConfiguration } from '@repo/project-revisions/src/storage/create-blob-storage.ts';
import { LocalDiskBlobStorage } from '@repo/project-revisions/src/storage/local-disk-blob-storage.ts';
import { S3BlobStorage } from '@repo/project-revisions/src/storage/s3-blob-storage.ts';

import type { RevisionStorageConfiguration } from '@repo/shared-types/project-revisions/revision-storage-config';

function configuration(
  overrides: Partial<RevisionStorageConfiguration>
): RevisionStorageConfiguration {
  return {
    driver: 'local',
    s3Bucket: null,
    s3Prefix: 'projects',
    awsRegion: 'us-east-1',
    localDirectory: '/tmp/unlovable-revisions-test',
    ...overrides,
  };
}

describe('createBlobStorageFromConfiguration', () => {
  // TP05 (R14, E11)
  test('TP05 the local driver builds local disk storage', () => {
    expect(createBlobStorageFromConfiguration(configuration({ driver: 'local' }))).toBeInstanceOf(
      LocalDiskBlobStorage
    );
  });

  test('TP05 the s3 driver with a bucket builds S3 storage', () => {
    expect(
      createBlobStorageFromConfiguration(configuration({ driver: 's3', s3Bucket: 'bucket-a' }))
    ).toBeInstanceOf(S3BlobStorage);
  });

  test('TP05 the s3 driver without a bucket is refused with a clear configuration error', () => {
    expect(() =>
      createBlobStorageFromConfiguration(configuration({ driver: 's3', s3Bucket: null }))
    ).toThrow(
      'Revision storage driver is "s3" but no bucket is configured. Set S3_ARTIFACT_BUCKET or use REVISION_STORAGE_DRIVER=local.'
    );
  });
});
