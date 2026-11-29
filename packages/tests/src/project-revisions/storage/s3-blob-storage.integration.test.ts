import { randomUUID } from 'node:crypto';

import { describe, expect, test } from 'bun:test';

import { S3BlobStorage } from '@repo/project-revisions/src/storage/s3-blob-storage.ts';

// Integration test against a real bucket. It writes real objects, so it only runs when you opt in:
//   RUN_S3_INTEGRATION_TESTS=1 S3_INTEGRATION_TEST_BUCKET=<bucket> AWS_REGION=<region> bun test <this file>
// AWS credentials come from the usual SDK chain. Without the opt-in it skips.
const bucket = process.env.S3_INTEGRATION_TEST_BUCKET?.trim();
const optedIn = process.env.RUN_S3_INTEGRATION_TESTS === '1' && Boolean(bucket);

describe.skipIf(!optedIn)('S3BlobStorage against a real bucket', () => {
  // TP06 (R12, E10)
  test('TP06 a first write is created and a second write of the same key already exists', async () => {
    const storage = new S3BlobStorage({
      bucket: bucket!,
      region: process.env.AWS_REGION ?? 'us-east-1',
    });
    const key = `integration-tests/revisions/${randomUUID()}/manifest.json`;
    const encoder = new TextEncoder();

    const first = await storage.putObjectIfAbsent({
      key,
      body: encoder.encode('first'),
      contentType: 'application/json',
    });
    const second = await storage.putObjectIfAbsent({
      key,
      body: encoder.encode('second'),
      contentType: 'application/json',
    });

    expect(first).toBe('created');
    expect(second).toBe('already_exists');
    expect(new TextDecoder().decode(await storage.getObject(key))).toBe('first');
  });
});
