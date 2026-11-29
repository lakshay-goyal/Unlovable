import path from 'node:path';

import { describe, expect, test } from 'bun:test';

import { readRevisionStorageConfiguration } from '@repo/project-revisions/src/revision-storage-config.ts';

describe('revision storage configuration', () => {
  // TP18 (R8)
  test('TP18 without a bucket the driver is local with the default directory and prefix', () => {
    const configuration = readRevisionStorageConfiguration({});

    expect(configuration.driver).toBe('local');
    expect(configuration.s3Bucket).toBeNull();
    expect(configuration.s3Prefix).toBe('projects');
    expect(configuration.localDirectory).toBe(path.resolve(process.cwd(), '../../.data/revisions'));
  });

  test('TP18 S3_ARTIFACT_BUCKET or AWS_S3_BUCKET switches the driver to s3', () => {
    const fromArtifactBucket = readRevisionStorageConfiguration({ S3_ARTIFACT_BUCKET: 'bucket-a' });
    const fromAwsBucket = readRevisionStorageConfiguration({ AWS_S3_BUCKET: 'bucket-b' });

    expect(fromArtifactBucket.driver).toBe('s3');
    expect(fromArtifactBucket.s3Bucket).toBe('bucket-a');
    expect(fromAwsBucket.driver).toBe('s3');
    expect(fromAwsBucket.s3Bucket).toBe('bucket-b');
  });

  test('TP18 explicit driver, prefix and local directory win', () => {
    const configuration = readRevisionStorageConfiguration({
      REVISION_STORAGE_DRIVER: 'local',
      S3_ARTIFACT_BUCKET: 'bucket-a',
      REVISION_S3_PREFIX: 'custom',
      LOCAL_REVISION_STORAGE_DIR: '/tmp/revisions',
    });

    expect(configuration.driver).toBe('local');
    expect(configuration.s3Prefix).toBe('custom');
    expect(configuration.localDirectory).toBe('/tmp/revisions');
  });
});
