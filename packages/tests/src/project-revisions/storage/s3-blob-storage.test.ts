import { describe, expect, test } from 'bun:test';

import { BlobNotFoundError } from '@repo/project-revisions/src/storage/blob-storage.ts';
import { S3BlobStorage } from '@repo/project-revisions/src/storage/s3-blob-storage.ts';

import type { S3Client } from '@aws-sdk/client-s3';

type SentCommand = { name: string; input: Record<string, unknown> };

/** A stand-in S3 client: records each command it is sent and answers from a queue of replies. */
function createFakeS3Client(replies: Array<() => unknown>) {
  const sentCommands: SentCommand[] = [];
  const client = {
    async send(command: { constructor: { name: string }; input: Record<string, unknown> }) {
      sentCommands.push({ name: command.constructor.name, input: command.input });
      const reply = replies.shift();
      if (!reply) throw new Error('fake S3 client has no reply left');
      return reply();
    },
  };
  return { s3Client: client as unknown as S3Client, sentCommands };
}

function s3Error(name: string, httpStatusCode: number): Error {
  return Object.assign(new Error(name), { name, $metadata: { httpStatusCode } });
}

function putInput() {
  return {
    key: 'projects/project-1/revisions/revision-1/manifest.json',
    body: new TextEncoder().encode('{}'),
    contentType: 'application/json',
  };
}

describe('S3BlobStorage', () => {
  // TP19 (R12)
  test('TP19 a put is a conditional, checksummed, encrypted write', async () => {
    const { s3Client, sentCommands } = createFakeS3Client([() => ({})]);
    const storage = new S3BlobStorage({ bucket: 'bucket-a', region: 'us-east-1', s3Client });

    const result = await storage.putObjectIfAbsent(putInput());

    expect(result).toBe('created');
    expect(sentCommands).toHaveLength(1);
    expect(sentCommands[0]?.name).toBe('PutObjectCommand');
    expect(sentCommands[0]?.input).toMatchObject({
      Bucket: 'bucket-a',
      Key: 'projects/project-1/revisions/revision-1/manifest.json',
      ContentType: 'application/json',
      IfNoneMatch: '*',
      ChecksumAlgorithm: 'SHA256',
      ServerSideEncryption: 'AES256',
    });
  });

  // TP19 (R12, E10)
  test('TP19 HTTP 412 means the object already exists', async () => {
    const { s3Client } = createFakeS3Client([
      () => {
        throw s3Error('SomeOtherName', 412);
      },
    ]);
    const storage = new S3BlobStorage({ bucket: 'bucket-a', region: 'us-east-1', s3Client });

    expect(await storage.putObjectIfAbsent(putInput())).toBe('already_exists');
  });

  test('TP19 a PreconditionFailed error name means the object already exists', async () => {
    const { s3Client } = createFakeS3Client([
      () => {
        throw Object.assign(new Error('PreconditionFailed'), { name: 'PreconditionFailed' });
      },
    ]);
    const storage = new S3BlobStorage({ bucket: 'bucket-a', region: 'us-east-1', s3Client });

    expect(await storage.putObjectIfAbsent(putInput())).toBe('already_exists');
  });

  test('TP19 any other S3 failure is rethrown', async () => {
    const { s3Client } = createFakeS3Client([
      () => {
        throw s3Error('InternalError', 500);
      },
    ]);
    const storage = new S3BlobStorage({ bucket: 'bucket-a', region: 'us-east-1', s3Client });

    await expect(storage.putObjectIfAbsent(putInput())).rejects.toThrow('InternalError');
  });

  test('TP19 reading a missing key raises BlobNotFoundError', async () => {
    const { s3Client } = createFakeS3Client([
      () => {
        throw s3Error('NoSuchKey', 404);
      },
    ]);
    const storage = new S3BlobStorage({ bucket: 'bucket-a', region: 'us-east-1', s3Client });

    await expect(storage.getObject('projects/missing.json')).rejects.toBeInstanceOf(
      BlobNotFoundError
    );
  });

  test('TP19 reading an existing key returns the body bytes', async () => {
    const { s3Client } = createFakeS3Client([
      () => ({ Body: { transformToByteArray: async () => new TextEncoder().encode('stored') } }),
    ]);
    const storage = new S3BlobStorage({ bucket: 'bucket-a', region: 'us-east-1', s3Client });

    const bytes = await storage.getObject('projects/existing.json');

    expect(new TextDecoder().decode(bytes)).toBe('stored');
  });
});
