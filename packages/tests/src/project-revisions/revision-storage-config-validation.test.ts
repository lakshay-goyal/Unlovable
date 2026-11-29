import { describe, expect, test } from 'bun:test';

import { readRevisionStorageConfiguration } from '@repo/project-revisions/src/revision-storage-config.ts';

describe('revision storage configuration validation', () => {
  test('an unknown REVISION_STORAGE_DRIVER is rejected, naming the variable', () => {
    expect(() => readRevisionStorageConfiguration({ REVISION_STORAGE_DRIVER: 'ftp' })).toThrow(
      'REVISION_STORAGE_DRIVER must be "s3" or "local"; received "ftp".'
    );
  });

  test('REVISION_STORAGE_DRIVER=s3 without a bucket is rejected, naming the bucket variables', () => {
    expect(() => readRevisionStorageConfiguration({ REVISION_STORAGE_DRIVER: 's3' })).toThrow(
      'REVISION_STORAGE_DRIVER is "s3" but neither S3_ARTIFACT_BUCKET nor AWS_S3_BUCKET is set.'
    );
  });

  test('REVISION_STORAGE_DRIVER=s3 with a blank bucket is rejected', () => {
    expect(() =>
      readRevisionStorageConfiguration({ REVISION_STORAGE_DRIVER: 's3', S3_ARTIFACT_BUCKET: '  ' })
    ).toThrow('neither S3_ARTIFACT_BUCKET nor AWS_S3_BUCKET is set');
  });

  test('REVISION_STORAGE_DRIVER=s3 with a bucket is accepted', () => {
    const configuration = readRevisionStorageConfiguration({
      REVISION_STORAGE_DRIVER: 's3',
      AWS_S3_BUCKET: 'bucket-b',
    });

    expect(configuration.driver).toBe('s3');
    expect(configuration.s3Bucket).toBe('bucket-b');
  });

  test('the region comes from AWS_REGION, then AWS_DEFAULT_REGION, then us-east-1', () => {
    expect(
      readRevisionStorageConfiguration({
        AWS_REGION: 'eu-west-1',
        AWS_DEFAULT_REGION: 'ap-south-1',
      }).awsRegion
    ).toBe('eu-west-1');
    expect(readRevisionStorageConfiguration({ AWS_DEFAULT_REGION: 'ap-south-1' }).awsRegion).toBe(
      'ap-south-1'
    );
    expect(readRevisionStorageConfiguration({ AWS_REGION: ' ' }).awsRegion).toBe('us-east-1');
    expect(readRevisionStorageConfiguration({}).awsRegion).toBe('us-east-1');
  });
});
