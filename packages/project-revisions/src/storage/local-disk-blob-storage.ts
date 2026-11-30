/**
 * Blob storage on the local disk, for development without S3. A write goes to a
 * temporary file first and is then hard-linked to its final name: the link is
 * atomic, so a reader never sees half a file, and it fails with EEXIST when the
 * object already exists, so an object is never overwritten.
 */
/**
 * Blob storage on the local disk, for development without S3. A write goes to a
 * temporary file first and is then hard-linked to its final name: the link is
 * atomic, so a reader never sees half a file, and it fails with EEXIST when the
 * object already exists, so an object is never overwritten.
 */
import { randomUUID } from 'node:crypto';
import { link, mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { BlobNotFoundError } from './blob-storage';

import type { BlobStorage } from '@repo/shared-types/project-revisions/storage/blob-storage';

function hasErrorCode(error: unknown, code: string): boolean {
  return (error as NodeJS.ErrnoException | null)?.code === code;
}

export class LocalDiskBlobStorage implements BlobStorage {
  private readonly rootDirectory: string;

  constructor(options: { rootDirectory: string }) {
    this.rootDirectory = options.rootDirectory;
  }

  async putObjectIfAbsent(input: {
    key: string;
    body: Uint8Array;
    contentType: string;
  }): Promise<'created' | 'already_exists'> {
    // Step 1: work out the final path; a ".." segment could escape the root folder.
    const finalPath = this.resolvePathForKey(input.key);

    // Step 2: make sure the folder exists.
    await mkdir(path.dirname(finalPath), { recursive: true });

    // Step 3: write the bytes to a temporary file nobody reads.
    const temporaryPath = `${finalPath}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporaryPath, input.body);

      // Step 4: link it to the final name; EEXIST means another write got there first.
      await link(temporaryPath, finalPath);
      return 'created';
    } catch (error) {
      if (hasErrorCode(error, 'EEXIST')) return 'already_exists';
      throw error;
    } finally {
      // Step 5: the temporary name is never needed afterwards (it may not exist if the write failed).
      await unlink(temporaryPath).catch(() => undefined);
    }
  }

  async getObject(key: string): Promise<Uint8Array> {
    try {
      return new Uint8Array(await readFile(this.resolvePathForKey(key)));
    } catch (error) {
      if (hasErrorCode(error, 'ENOENT')) throw new BlobNotFoundError(key);
      throw error;
    }
  }

  private resolvePathForKey(key: string): string {
    if (key.split('/').includes('..')) {
      throw new Error(`The storage key "${key}" is not allowed because it contains "..".`);
    }
    return path.join(this.rootDirectory, key);
  }
}
