import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';

function getBucketName() {
  return process.env.S3_ARTIFACT_BUCKET ?? process.env.AWS_S3_BUCKET ?? '';
}

function getRegion() {
  return process.env.AWS_REGION ?? 'us-east-1';
}

let s3Client: S3Client | null = null;

function getS3Client() {
  s3Client ??= new S3Client({
    region: getRegion(),
  });

  return s3Client;
}

export function isS3ArtifactStorageConfigured() {
  return Boolean(getBucketName());
}

export async function downloadArtifactXml(key: string) {
  const bucket = getBucketName();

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
