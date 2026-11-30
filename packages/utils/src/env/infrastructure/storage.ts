import type { Environment } from '@repo/utils/env/secrets/types';

export function readArtifactStorageConfiguration(environment: Environment = process.env) {
  return {
    bucket: environment.S3_ARTIFACT_BUCKET ?? environment.AWS_S3_BUCKET ?? '',
    region: environment.AWS_REGION ?? 'us-east-1',
  };
}
