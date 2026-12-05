import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';

import {
  S3_CONNECTION_TIMEOUT_MS,
  S3_REQUEST_TIMEOUT_MS,
} from '@repo/utils/constants/network/timeouts';
import { readArtifactStorageConfiguration } from '@repo/utils/env/infrastructure/storage';

let s3Client: S3Client | null = null;

function getS3Client() {
  s3Client ??= new S3Client({
    region: readArtifactStorageConfiguration().region,
    requestHandler: {
      connectionTimeout: S3_CONNECTION_TIMEOUT_MS,
      requestTimeout: S3_REQUEST_TIMEOUT_MS,
    },
  });

  return s3Client;
}

export function isS3ArtifactStorageConfigured() {
  return Boolean(readArtifactStorageConfiguration().bucket);
}

export async function downloadArtifactXml(key: string) {
  const bucket = readArtifactStorageConfiguration().bucket;

  if (!bucket) {
    throw new Error('S3 artifact bucket is not configured.');
  }

  const response = await getS3Client().send(
    new GetObjectCommand({
      Bucket: bucket,
      Key: key,
    })
  );

  if (!response.Body) {
    throw new Error('S3 artifact response did not include a body.');
  }

  return response.Body.transformToString('utf-8');
}
