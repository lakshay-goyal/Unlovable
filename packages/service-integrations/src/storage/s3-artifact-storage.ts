import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

const defaultPrefix = 'codegen';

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

export function buildArtifactS3Key(userId: string, codeGenerationId: string) {
  const prefix = (process.env.S3_ARTIFACT_PREFIX ?? defaultPrefix).replace(/\/+$/, '');

  return `${prefix}/${userId}/${codeGenerationId}/artifact.xml`;
}

export async function uploadArtifactXml(key: string, xml: string) {
  const bucket = getBucketName();

  if (!bucket) {
    throw new Error('S3 artifact bucket is not configured.');
  }

  await getS3Client().send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: xml,
      ContentType: 'application/xml; charset=utf-8',
    })
  );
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
