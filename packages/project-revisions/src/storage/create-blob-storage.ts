/**
 * Builds the blob storage the configuration asks for: S3 in production, the
 * local disk in development. Called by createRevisionStoreFromEnvironment.
 */

/**
 * Builds the blob storage the configuration asks for: S3 in production, the
 * local disk in development. Called by createRevisionStoreFromEnvironment.
 */
/**
 * Builds the blob storage the configuration asks for: S3 in production, the
 * local disk in development. Called by createRevisionStoreFromEnvironment.
 */
/**
 * Builds the blob storage the configuration asks for: S3 in production, the
 * local disk in development. Called by createRevisionStoreFromEnvironment.
 */
import { LocalDiskBlobStorage } from './local-disk-blob-storage';
import { S3BlobStorage } from './s3-blob-storage';

import type { RevisionStorageConfiguration } from '@repo/shared-types/project-revisions/revision-storage-config';
import type { BlobStorage } from '@repo/shared-types/project-revisions/storage/blob-storage';

export function createBlobStorageFromConfiguration(
  configuration: RevisionStorageConfiguration
): BlobStorage {
  if (configuration.driver === 'local') {
    return new LocalDiskBlobStorage({ rootDirectory: configuration.localDirectory });
  }
  if (!configuration.s3Bucket) {
    throw new Error(
      'Revision storage driver is "s3" but no bucket is configured. Set S3_ARTIFACT_BUCKET or use REVISION_STORAGE_DRIVER=local.'
    );
  }
  return new S3BlobStorage({ bucket: configuration.s3Bucket, region: configuration.awsRegion });
}
