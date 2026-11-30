// Regression tests for review 03 findings F2, F3, F4 and F5.
// Regression tests for review 03 findings F2, F3, F4 and F5.
// Regression tests for review 03 findings F2, F3, F4 and F5.
// Regression tests for review 03 findings F2, F3, F4 and F5.
import { describe, expect, test } from 'bun:test';

import { StorageBackedRevisionStore } from '@repo/project-revisions/src/commits/storage-backed-revision-store.ts';
import {
  InvalidRevisionFilePathError,
  RevisionConflictError,
  RevisionIntegrityError,
} from '@repo/project-revisions/src/revision-types.ts';
import { BlobNotFoundError } from '@repo/project-revisions/src/storage/blob-storage.ts';
import { InMemoryBlobStorage } from '@repo/project-revisions/src/storage/in-memory-blob-storage.ts';
import { InMemoryRevisionRepository } from '@repo/project-revisions/src/storage/in-memory-revision-repository.ts';

import type { RevisionSnapshotCodec } from '@repo/shared-types/project-revisions/commits/revision-commit-parts';
import type {
  CommitRevisionInput,
  RevisionFile,
} from '@repo/shared-types/project-revisions/revision-types';

const fakeSnapshotCodec: RevisionSnapshotCodec = {
  serialize: (input) => JSON.stringify(input),
  parse: (xml) => {
    const parsed = JSON.parse(xml) as {
      projectId: string;
      revisionId: string;
      parentRevisionId: string | null;
      techStack: string;
      title: string;
      files: { path: string; content: string }[];
    };
    return { ...parsed, files: parsed.files.map((f) => ({ path: f.path, content: f.content })) };
  },
};

function fakeCreatePatch(input: { baseFiles: RevisionFile[]; nextFiles: RevisionFile[] }) {
  const baseByPath = new Map(input.baseFiles.map((file) => [file.path, file.content]));
  const nextByPath = new Map(input.nextFiles.map((file) => [file.path, file.content]));
  const changedPaths = [...new Set([...baseByPath.keys(), ...nextByPath.keys()])]
    .filter((path) => baseByPath.get(path) !== nextByPath.get(path))
    .sort();
  return { patchText: changedPaths.map((path) => `changed ${path}\n`).join(''), changedPaths };
}

/** Blob storage whose reads can be made to fail like an S3 outage. */
class FlakyBlobStorage extends InMemoryBlobStorage {
  readError: Error | null = null;

  override async getObject(key: string): Promise<Uint8Array> {
    if (this.readError) throw this.readError;
    return super.getObject(key);
  }
}

function createStore(
  blobStorage: InMemoryBlobStorage = new FlakyBlobStorage(),
  revisionRepository = new InMemoryRevisionRepository()
) {
  revisionRepository.setProjectHead('project-1', null);
  revisionRepository.setProjectHead('project-2', null);
  const store = new StorageBackedRevisionStore({
    blobStorage,
    revisionRepository,
    keyPrefix: 'projects',
    snapshotCodec: fakeSnapshotCodec,
    createPatch: fakeCreatePatch,
    getLanguage: (path) => path.split('.').pop() ?? 'text',
    clock: { now: () => new Date('2026-11-28T10:00:00.000Z') },
  });
  return { blobStorage, revisionRepository, store };
}

function commitInput(overrides: Partial<CommitRevisionInput> = {}): CommitRevisionInput {
  return {
    projectId: 'project-1',
    turnId: 'turn-1',
    parentRevisionId: null,
    source: 'create',
    techStack: 'reactjs',
    title: 'Todo app',
    files: [{ path: 'src/App.tsx', content: 'export const App = () => null;' }],
    ...overrides,
  };
}

describe('review F2: only integrity failures become RevisionIntegrityError', () => {
  test('an S3 outage while loading a snapshot surfaces the storage error unchanged', async () => {
    const blobStorage = new FlakyBlobStorage();
    const { store } = createStore(blobStorage);
    const committed = await store.commitRevision(commitInput());
    const outage = new Error('S3 unavailable');
    blobStorage.readError = outage;

    const attempt = store.loadRevisionFiles({
      projectId: 'project-1',
      revisionId: committed.revisionId,
    });

    await expect(attempt).rejects.toBe(outage);
  });

  test('an S3 outage while loading the parent fails the edit with the storage error, not integrity', async () => {
    const blobStorage = new FlakyBlobStorage();
    const { store } = createStore(blobStorage);
    const parent = await store.commitRevision(commitInput());
    const outage = new Error('S3 unavailable');
    blobStorage.readError = outage;

    const attempt = store.commitRevision(
      commitInput({
        turnId: 'turn-2',
        parentRevisionId: parent.revisionId,
        source: 'edit',
        files: [{ path: 'src/App.tsx', content: 'edited' }],
      })
    );

    await expect(attempt).rejects.toBe(outage);
  });

  test('a missing snapshot raises RevisionIntegrityError that keeps the not-found cause', async () => {
    const { blobStorage, store } = createStore();
    const committed = await store.commitRevision(commitInput());
    blobStorage.objects.delete(committed.snapshotKey);

    const error = await store
      .loadRevisionFiles({ projectId: 'project-1', revisionId: committed.revisionId })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(RevisionIntegrityError);
    expect((error as Error).cause).toBeInstanceOf(BlobNotFoundError);
  });

  test('non-gzip snapshot bytes raise RevisionIntegrityError that keeps the decode cause', async () => {
    const { blobStorage, store } = createStore();
    const committed = await store.commitRevision(commitInput());
    blobStorage.objects.set(committed.snapshotKey, new TextEncoder().encode('not gzip'));

    const error = await store
      .loadRevisionFiles({ projectId: 'project-1', revisionId: committed.revisionId })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(RevisionIntegrityError);
    expect((error as Error).cause).toBeDefined();
  });
});

describe('review F3: a concurrent winner of the same turn is returned, not our prepared revision', () => {
  test('the store returns the winner revision id and keys and HEAD points at the winner', async () => {
    const blobStorage = new InMemoryBlobStorage();
    // The other writer commits turn-1 through its own repository, leaving real blobs behind.
    const otherWriter = createStore(blobStorage);
    await otherWriter.store.commitRevision(commitInput());
    const winner = await otherWriter.revisionRepository.findRevisionByTurnId('turn-1');
    if (!winner) throw new Error('the other writer did not commit');

    const { revisionRepository, store } = createStore(blobStorage);
    revisionRepository.simulateConcurrentCommitOnNextInsert(winner);

    const committed = await store.commitRevision(commitInput());

    expect(committed.wasAlreadyCommitted).toBe(true);
    expect(committed.revisionId).toBe(winner.id);
    expect(committed.snapshotKey).toBe(winner.snapshotKey);
    expect(revisionRepository.headRevisionIdByProject.get('project-1')).toBe(winner.id);
  });

  test('without an explicit winner the simulated writer still uses its own revision id and moves HEAD', async () => {
    const { revisionRepository, store } = createStore();
    revisionRepository.simulateConcurrentCommitOnNextInsert();

    const committed = await store.commitRevision(commitInput());

    const stored = await revisionRepository.findRevisionByTurnId('turn-1');
    expect(committed.revisionId).toBe(stored!.id);
    expect(revisionRepository.headRevisionIdByProject.get('project-1')).toBe(stored!.id);
  });
});

describe('review F4: one spelling per path', () => {
  test('empty and dot segments collapse onto the plain path, keeping the last content', async () => {
    const { store } = createStore();

    const committed = await store.commitRevision(
      commitInput({
        files: [
          { path: 'src/./a.ts', content: 'dot' },
          { path: 'src//a.ts', content: 'double slash' },
          { path: 'src/a.ts/', content: 'trailing slash' },
        ],
      })
    );

    expect(
      await store.loadRevisionFiles({ projectId: 'project-1', revisionId: committed.revisionId })
    ).toEqual([{ path: 'src/a.ts', content: 'trailing slash' }]);
  });

  test('a path that is only dots and slashes is rejected', async () => {
    const { blobStorage, store } = createStore();

    for (const badPath of ['.', './.', '//', 'src/../..']) {
      await expect(
        store.commitRevision(commitInput({ files: [{ path: badPath, content: 'x' }] }))
      ).rejects.toBeInstanceOf(InvalidRevisionFilePathError);
    }
    expect(blobStorage.objects.size).toBe(0);
  });
});

describe('review F5: a turn id from another project does not leak that project revision', () => {
  test('replaying a turn under a different project id is refused', async () => {
    const { store } = createStore();
    await store.commitRevision(commitInput({ projectId: 'project-1' }));

    const attempt = store.commitRevision(commitInput({ projectId: 'project-2' }));

    await expect(attempt).rejects.toBeInstanceOf(RevisionConflictError);
  });
});
