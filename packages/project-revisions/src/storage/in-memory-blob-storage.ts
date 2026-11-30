/**
 * Blob storage kept in a Map, for unit tests. Bytes are copied on the way in and
 * out so a test cannot change a stored object by accident.
 */
/**
 * Blob storage kept in a Map, for unit tests. Bytes are copied on the way in and
 * out so a test cannot change a stored object by accident.
 */
import { BlobNotFoundError } from './blob-storage';

import type { BlobStorage } from '@repo/shared-types/project-revisions/storage/blob-storage';

export class InMemoryBlobStorage implements BlobStorage {
  readonly objects = new Map<string, Uint8Array<ArrayBuffer>>();
  private nextPutError: Error | null = null;

  /** Makes the next `putObjectIfAbsent` call throw this error (e.g. "S3 is down"). */
  failNextPutWith(error: Error): void {
    this.nextPutError = error;
  }

  async putObjectIfAbsent(input: {
    key: string;
    body: Uint8Array;
    contentType: string;
  }): Promise<'created' | 'already_exists'> {
    if (this.nextPutError) {
      const error = this.nextPutError;
      this.nextPutError = null;
      throw error;
    }
    if (this.objects.has(input.key)) return 'already_exists';
    this.objects.set(input.key, new Uint8Array(input.body));
    return 'created';
  }

  async getObject(key: string): Promise<Uint8Array> {
    const stored = this.objects.get(key);
    if (!stored) throw new BlobNotFoundError(key);
    return new Uint8Array(stored);
  }
}
