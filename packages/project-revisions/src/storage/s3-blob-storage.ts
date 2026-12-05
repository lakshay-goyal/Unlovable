/**
 * Blob storage on Amazon S3 for production. Every write is conditional
 * (`IfNoneMatch: '*'`), so an object is written once and never overwritten,
 * checksummed with SHA-256 and encrypted at rest.
 * Modelled on packages/service-integrations/src/storage/s3-artifact-storage.ts.
 */
/**
 * Blob storage on Amazon S3 for production. Every write is conditional
 * (`IfNoneMatch: '*'`), so an object is written once and never overwritten,
 * checksummed with SHA-256 and encrypted at rest.
 * Modelled on packages/service-integrations/src/storage/s3-artifact-storage.ts.
 */
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

import {
  S3_CONNECTION_TIMEOUT_MS,
  S3_REQUEST_TIMEOUT_MS,
} from '@repo/utils/constants/network/timeouts';

import { BlobNotFoundError } from './blob-storage';

import type { BlobStorage } from '@repo/shared-types/project-revisions/storage/blob-storage';
import type { S3ErrorShape } from '@repo/shared-types/project-revisions/storage/s3-blob-storage';

/** S3 answers 412 Precondition Failed when `IfNoneMatch: '*'` finds an existing object. */
function isObjectAlreadyExistsError(error: unknown): boolean {
  const candidate = error as S3ErrorShape;
  return candidate?.$metadata?.httpStatusCode === 412 || candidate?.name === 'PreconditionFailed';
}

function isObjectMissingError(error: unknown): boolean {
  const candidate = error as S3ErrorShape;
  return candidate?.name === 'NoSuchKey' || candidate?.$metadata?.httpStatusCode === 404;
}

export class S3BlobStorage implements BlobStorage {
  private readonly bucket: string;
  private readonly s3Client: S3Client;

  constructor(options: { bucket: string; region: string; s3Client?: S3Client }) {
    this.bucket = options.bucket;
    this.s3Client =
      options.s3Client ??
      new S3Client({
        region: options.region,
        requestHandler: {
          connectionTimeout: S3_CONNECTION_TIMEOUT_MS,
          requestTimeout: S3_REQUEST_TIMEOUT_MS,
        },
      });
  }

  async putObjectIfAbsent(input: {
    key: string;
    body: Uint8Array;
    contentType: string;
  }): Promise<'created' | 'already_exists'> {
    try {
      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: input.key,
          Body: input.body,
          ContentType: input.contentType,
          IfNoneMatch: '*',
          ChecksumAlgorithm: 'SHA256',
          ServerSideEncryption: 'AES256',
        })
      );
      return 'created';
    } catch (error) {
      if (isObjectAlreadyExistsError(error)) return 'already_exists';
      throw error;
    }
  }

  async getObject(key: string): Promise<Uint8Array> {
    try {
      const response = await this.s3Client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key })
      );
      if (!response.Body) throw new Error(`S3 returned no body for "${key}".`);
      return await response.Body.transformToByteArray();
    } catch (error) {
      if (isObjectMissingError(error)) throw new BlobNotFoundError(key);
      throw error;
    }
  }
}
