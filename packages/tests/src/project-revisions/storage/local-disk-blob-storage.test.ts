import { chmod, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { BlobNotFoundError } from '@repo/project-revisions/src/storage/blob-storage.ts';
import { LocalDiskBlobStorage } from '@repo/project-revisions/src/storage/local-disk-blob-storage.ts';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

async function listFilesRecursively(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(directory, path.join(entry.parentPath, entry.name)))
    .sort();
}

describe('LocalDiskBlobStorage', () => {
  let rootDirectory: string;

  beforeEach(async () => {
    rootDirectory = await mkdtemp(path.join(tmpdir(), 'revisions-blob-'));
  });

  afterEach(async () => {
    await chmod(rootDirectory, 0o700).catch(() => undefined);
    await rm(rootDirectory, { recursive: true, force: true });
  });

  // TP03 (R13, E10)
  test('TP03 a new object is created, a second write keeps the first bytes, and no temporary file is left', async () => {
    const storage = new LocalDiskBlobStorage({ rootDirectory });
    const key = 'projects/project-1/revisions/revision-1/manifest.json';

    const firstResult = await storage.putObjectIfAbsent({
      key,
      body: encoder.encode('first'),
      contentType: 'application/json',
    });
    const secondResult = await storage.putObjectIfAbsent({
      key,
      body: encoder.encode('second'),
      contentType: 'application/json',
    });

    expect(firstResult).toBe('created');
    expect(secondResult).toBe('already_exists');
    expect(decoder.decode(await storage.getObject(key))).toBe('first');
    expect(await readFile(path.join(rootDirectory, key), 'utf8')).toBe('first');
    expect(await listFilesRecursively(rootDirectory)).toEqual([key]);
  });

  // TP04 (R13)
  test('TP04 reading a missing key raises BlobNotFoundError', async () => {
    const storage = new LocalDiskBlobStorage({ rootDirectory });

    await expect(storage.getObject('projects/missing/snapshot.xml.gz')).rejects.toBeInstanceOf(
      BlobNotFoundError
    );
  });

  test('TP04 a key containing ".." is refused and nothing is written outside the root', async () => {
    const storage = new LocalDiskBlobStorage({ rootDirectory });

    await expect(
      storage.putObjectIfAbsent({
        key: '../escaped.txt',
        body: encoder.encode('x'),
        contentType: 'text/plain',
      })
    ).rejects.toThrow();
    expect(await readdir(path.dirname(rootDirectory))).not.toContain('escaped.txt');
    expect(await listFilesRecursively(rootDirectory)).toEqual([]);
  });

  // TP25 (R13)
  test('TP25 a write into a read-only directory surfaces EACCES and leaves no temporary file', async () => {
    const storage = new LocalDiskBlobStorage({ rootDirectory });
    await chmod(rootDirectory, 0o500);

    const failure = await storage
      .putObjectIfAbsent({ key: 'a.txt', body: encoder.encode('x'), contentType: 'text/plain' })
      .then(
        () => null,
        (error: unknown) => error as NodeJS.ErrnoException
      );

    expect(failure?.code).toBe('EACCES');
    await chmod(rootDirectory, 0o700);
    expect(await listFilesRecursively(rootDirectory)).toEqual([]);
  });

  test('TP25 two concurrent writes of one key give one created and one already_exists, keeping the winner', async () => {
    const storage = new LocalDiskBlobStorage({ rootDirectory });
    const key = 'projects/project-1/threads/thread-1/turns/turn-1.xml';

    const results = await Promise.all([
      storage.putObjectIfAbsent({ key, body: encoder.encode('left'), contentType: 'text/plain' }),
      storage.putObjectIfAbsent({ key, body: encoder.encode('right'), contentType: 'text/plain' }),
    ]);

    expect([...results].sort()).toEqual(['already_exists', 'created']);
    const winnerBody = results[0] === 'created' ? 'left' : 'right';
    expect(decoder.decode(await storage.getObject(key))).toBe(winnerBody);
    expect(await listFilesRecursively(rootDirectory)).toEqual([key]);
  });
});
