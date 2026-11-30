import { describe, expect, test } from 'bun:test';

import {
  buildRevisionPatchKey,
  buildRevisionSnapshotKey,
  buildTurnTranscriptKey,
} from '@repo/project-revisions/src/commits/revision-keys.ts';
import { calculateSha256Hex } from '@repo/project-revisions/src/commits/revision-manifest.ts';
import { StorageBackedRevisionStore } from '@repo/project-revisions/src/commits/storage-backed-revision-store.ts';
import {
  EmptyRevisionError,
  InvalidRevisionFilePathError,
  RevisionConflictError,
  RevisionIntegrityError,
  RevisionNotFoundError,
} from '@repo/project-revisions/src/revision-types.ts';
import { InMemoryBlobStorage } from '@repo/project-revisions/src/storage/in-memory-blob-storage.ts';
import { InMemoryRevisionRepository } from '@repo/project-revisions/src/storage/in-memory-revision-repository.ts';

import type { RevisionSnapshotCodec } from '@repo/shared-types/project-revisions/commits/revision-commit-parts';
import type {
  CommitRevisionInput,
  RevisionFile,
} from '@repo/shared-types/project-revisions/revision-types';

// Cross-spec seams (spec 02 codec and language, spec 04 patch) are replaced by simple fakes.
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
    return {
      projectId: parsed.projectId,
      revisionId: parsed.revisionId,
      parentRevisionId: parsed.parentRevisionId,
      techStack: parsed.techStack,
      title: parsed.title,
      files: parsed.files.map((file) => ({ path: file.path, content: file.content })),
    };
  },
};

/** Fake patch: lists added, removed and changed paths, one line each. */
function fakeCreatePatch(input: { baseFiles: RevisionFile[]; nextFiles: RevisionFile[] }) {
  const baseByPath = new Map(input.baseFiles.map((file) => [file.path, file.content]));
  const nextByPath = new Map(input.nextFiles.map((file) => [file.path, file.content]));
  const allPaths = new Set([...baseByPath.keys(), ...nextByPath.keys()]);
  const changedPaths = [...allPaths]
    .filter((path) => baseByPath.get(path) !== nextByPath.get(path))
    .sort();
  return {
    patchText: changedPaths.map((path) => `changed ${path}\n`).join(''),
    changedPaths,
  };
}

function fakeGetLanguage(path: string): string {
  return path.split('.').pop() ?? 'text';
}

const fixedClock = { now: () => new Date('2026-11-28T10:00:00.000Z') };
const keyPrefix = 'projects';

function createStoreWithFakes() {
  const blobStorage = new InMemoryBlobStorage();
  const revisionRepository = new InMemoryRevisionRepository();
  revisionRepository.setProjectHead('project-1', null);
  revisionRepository.setProjectHead('project-2', null);
  const store = new StorageBackedRevisionStore({
    blobStorage,
    revisionRepository,
    keyPrefix,
    snapshotCodec: fakeSnapshotCodec,
    createPatch: fakeCreatePatch,
    getLanguage: fakeGetLanguage,
    clock: fixedClock,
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
    files: [
      { path: 'src/App.tsx', content: 'export const App = () => null;' },
      { path: 'package.json', content: '{"name":"todo"}' },
    ],
    ...overrides,
  };
}

const editedFiles: RevisionFile[] = [
  { path: 'src/App.tsx', content: 'export const App = () => "edited";' },
  { path: 'package.json', content: '{"name":"todo"}' },
];

function readBlobAsText(blobStorage: InMemoryBlobStorage, key: string): string {
  const bytes = blobStorage.objects.get(key);
  if (!bytes) throw new Error(`no blob at ${key}`);
  return new TextDecoder().decode(bytes);
}

describe('StorageBackedRevisionStore.commitRevision', () => {
  // TP07 (R1, E1)
  test('TP07 ./-prefixed and duplicate paths are stored once, sorted, keeping the last copy', async () => {
    const { store } = createStoreWithFakes();

    const committed = await store.commitRevision(
      commitInput({
        files: [
          { path: './src/b.ts', content: 'old b' },
          { path: 'src/a.ts', content: 'a' },
          { path: 'src/b.ts', content: 'new b' },
        ],
      })
    );

    expect(committed.fileCount).toBe(2);
    expect(
      await store.loadRevisionFiles({ projectId: 'project-1', revisionId: committed.revisionId })
    ).toEqual([
      { path: 'src/a.ts', content: 'a' },
      { path: 'src/b.ts', content: 'new b' },
    ]);
  });

  test('TP07 a path with .. is rejected and nothing is written', async () => {
    const { blobStorage, revisionRepository, store } = createStoreWithFakes();

    const attempt = store.commitRevision(
      commitInput({ files: [{ path: '../secrets.env', content: 'KEY=1' }] })
    );

    await expect(attempt).rejects.toBeInstanceOf(InvalidRevisionFilePathError);
    await expect(attempt).rejects.toThrow(
      'The file path "../secrets.env" is not allowed in a revision.'
    );
    expect(blobStorage.objects.size).toBe(0);
    expect(await revisionRepository.findRevisionByTurnId('turn-1')).toBeNull();
  });

  test('TP07 absolute and empty paths are rejected', async () => {
    const { blobStorage, store } = createStoreWithFakes();

    for (const badPath of ['/etc/passwd', '']) {
      await expect(
        store.commitRevision(commitInput({ files: [{ path: badPath, content: 'x' }] }))
      ).rejects.toBeInstanceOf(InvalidRevisionFilePathError);
    }
    expect(blobStorage.objects.size).toBe(0);
  });

  // TP26 (R1, E1)
  test('TP26 backslash paths collapse onto their slash form, keeping the last content', async () => {
    const { store } = createStoreWithFakes();

    const committed = await store.commitRevision(
      commitInput({
        files: [
          { path: '.\\src\\a.ts', content: 'from backslash' },
          { path: 'src/a.ts', content: 'from slash' },
        ],
      })
    );

    expect(
      await store.loadRevisionFiles({ projectId: 'project-1', revisionId: committed.revisionId })
    ).toEqual([{ path: 'src/a.ts', content: 'from slash' }]);
  });

  test('TP26 paths that become absolute, parent or empty after normalizing are rejected', async () => {
    const { blobStorage, store } = createStoreWithFakes();

    for (const badPath of ['\\etc\\passwd', '.\\..\\x', './']) {
      await expect(
        store.commitRevision(commitInput({ files: [{ path: badPath, content: 'x' }] }))
      ).rejects.toBeInstanceOf(InvalidRevisionFilePathError);
    }
    expect(blobStorage.objects.size).toBe(0);
  });

  test('TP26 files sort by code unit, the same on every machine', async () => {
    const { store } = createStoreWithFakes();

    const committed = await store.commitRevision(
      commitInput({
        files: [
          { path: 'b.ts', content: 'b' },
          { path: 'B.ts', content: 'B' },
          { path: 'a.ts', content: 'a' },
        ],
      })
    );

    const files = await store.loadRevisionFiles({
      projectId: 'project-1',
      revisionId: committed.revisionId,
    });
    expect(files.map((file) => file.path)).toEqual(['B.ts', 'a.ts', 'b.ts']);
    expect(committed.changedPaths).toEqual(['B.ts', 'a.ts', 'b.ts']);
  });

  // TP08 (R3, R5, R6, E9)
  test('TP08 a first commit writes snapshot and manifest only, becomes revision 1 and moves HEAD', async () => {
    const { blobStorage, revisionRepository, store } = createStoreWithFakes();

    const committed = await store.commitRevision(commitInput());

    const keyInput = {
      prefix: keyPrefix,
      projectId: 'project-1',
      revisionId: committed.revisionId,
    };
    expect(committed.revisionNumber).toBe(1);
    expect(committed.wasAlreadyCommitted).toBe(false);
    expect(committed.patchKey).toBeNull();
    expect(committed.fileCount).toBe(2);
    expect(committed.changedPaths).toEqual(['package.json', 'src/App.tsx']);
    expect(committed.snapshotKey).toBe(buildRevisionSnapshotKey(keyInput));
    expect([...blobStorage.objects.keys()].sort()).toEqual(
      [committed.manifestKey, committed.snapshotKey].sort()
    );
    expect(revisionRepository.headRevisionIdByProject.get('project-1')).toBe(committed.revisionId);

    const gzippedSnapshot = blobStorage.objects.get(committed.snapshotKey)!;
    const snapshotXml = new TextDecoder().decode(Bun.gunzipSync(gzippedSnapshot));
    expect(committed.bytes).toBe(gzippedSnapshot.byteLength);
    expect(committed.sha256).toBe(calculateSha256Hex(snapshotXml));
    expect(JSON.parse(snapshotXml)).toMatchObject({
      projectId: 'project-1',
      revisionId: committed.revisionId,
      parentRevisionId: null,
      techStack: 'reactjs',
      title: 'Todo app',
      createdAt: '2026-11-28T10:00:00.000Z',
    });
  });

  // TP09 (R3, R5, R6)
  test('TP09 a commit on a parent stores the patch, becomes revision 2 and moves HEAD', async () => {
    const { blobStorage, revisionRepository, store } = createStoreWithFakes();
    const first = await store.commitRevision(commitInput());

    const second = await store.commitRevision(
      commitInput({
        turnId: 'turn-2',
        parentRevisionId: first.revisionId,
        source: 'edit',
        files: editedFiles,
      })
    );

    expect(second.revisionNumber).toBe(2);
    expect(second.changedPaths).toEqual(['src/App.tsx']);
    expect(second.patchKey).toBe(
      buildRevisionPatchKey({
        prefix: keyPrefix,
        projectId: 'project-1',
        revisionId: second.revisionId,
      })
    );
    expect(readBlobAsText(blobStorage, second.patchKey!)).toBe('changed src/App.tsx\n');
    expect(revisionRepository.headRevisionIdByProject.get('project-1')).toBe(second.revisionId);
  });

  // TP10 (R2, E2)
  test('TP10 committing the same turn twice returns the first revision and writes no new blobs', async () => {
    const { blobStorage, store } = createStoreWithFakes();
    const first = await store.commitRevision(commitInput());
    const blobCountAfterFirst = blobStorage.objects.size;

    const replay = await store.commitRevision(commitInput());

    expect(replay.revisionId).toBe(first.revisionId);
    expect(replay.wasAlreadyCommitted).toBe(true);
    expect(blobStorage.objects.size).toBe(blobCountAfterFirst);
  });

  // TP20 (R2, E2)
  test('TP20 a turn redelivered after HEAD moved on returns its revision without a conflict', async () => {
    const { blobStorage, revisionRepository, store } = createStoreWithFakes();
    const first = await store.commitRevision(commitInput());
    const second = await store.commitRevision(
      commitInput({ turnId: 'turn-2', parentRevisionId: first.revisionId, files: editedFiles })
    );
    const blobCountBeforeReplay = blobStorage.objects.size;

    const replay = await store.commitRevision(commitInput());

    expect(replay.revisionId).toBe(first.revisionId);
    expect(replay.wasAlreadyCommitted).toBe(true);
    expect(revisionRepository.headRevisionIdByProject.get('project-1')).toBe(second.revisionId);
    expect(blobStorage.objects.size).toBe(blobCountBeforeReplay);
  });

  // TP21 (R2)
  test('TP21 replaying a turn returns the same revision fields as the first call', async () => {
    const { store } = createStoreWithFakes();
    const root = await store.commitRevision(commitInput());
    const child = await store.commitRevision(
      commitInput({ turnId: 'turn-2', parentRevisionId: root.revisionId, files: editedFiles })
    );

    const rootReplay = await store.commitRevision(commitInput());
    const childReplay = await store.commitRevision(
      commitInput({ turnId: 'turn-2', parentRevisionId: root.revisionId, files: editedFiles })
    );

    expect(rootReplay).toEqual({ ...root, wasAlreadyCommitted: true });
    expect(childReplay).toEqual({ ...child, wasAlreadyCommitted: true });
  });

  // TP11 (R8, E3)
  test('TP11 when another writer committed the same turn first, that revision is returned as already committed', async () => {
    const { revisionRepository, store } = createStoreWithFakes();
    revisionRepository.simulateConcurrentCommitOnNextInsert();

    const committed = await store.commitRevision(commitInput());

    const storedRevision = await revisionRepository.findRevisionByTurnId('turn-1');
    expect(committed.wasAlreadyCommitted).toBe(true);
    expect(storedRevision).not.toBeNull();
    expect(committed.revisionId).toBe(storedRevision!.id);
    expect(committed.revisionNumber).toBe(storedRevision!.number);
  });

  // TP12 (R4, E4)
  test('TP12 an edit that changes no file is refused and nothing new is written', async () => {
    const { blobStorage, revisionRepository, store } = createStoreWithFakes();
    const parent = await store.commitRevision(commitInput());
    const blobCountAfterParent = blobStorage.objects.size;

    const attempt = store.commitRevision(
      commitInput({ turnId: 'turn-2', parentRevisionId: parent.revisionId, source: 'edit' })
    );

    await expect(attempt).rejects.toBeInstanceOf(EmptyRevisionError);
    await expect(attempt).rejects.toThrow(
      'This change does not modify any file, so no new revision was created.'
    );
    expect(blobStorage.objects.size).toBe(blobCountAfterParent);
    expect(await revisionRepository.findRevisionByTurnId('turn-2')).toBeNull();
    expect(revisionRepository.headRevisionIdByProject.get('project-1')).toBe(parent.revisionId);
  });

  // TP13 (R7, E5)
  test('TP13 when HEAD moved before the commit, RevisionConflictError is thrown and HEAD stays put', async () => {
    const { revisionRepository, store } = createStoreWithFakes();
    const parent = await store.commitRevision(commitInput());
    revisionRepository.setProjectHead('project-1', 'revision-from-a-revert');

    const attempt = store.commitRevision(
      commitInput({ turnId: 'turn-2', parentRevisionId: parent.revisionId, files: editedFiles })
    );

    await expect(attempt).rejects.toBeInstanceOf(RevisionConflictError);
    await expect(attempt).rejects.toThrow(
      'The project changed while this revision was being saved. Please try again.'
    );
    expect(revisionRepository.headRevisionIdByProject.get('project-1')).toBe(
      'revision-from-a-revert'
    );
    expect(await revisionRepository.findRevisionByTurnId('turn-2')).toBeNull();
  });

  // TP23 (R7)
  test('TP23 a create commit while the project already has a HEAD is a conflict', async () => {
    const { revisionRepository, store } = createStoreWithFakes();
    const first = await store.commitRevision(commitInput());

    await expect(
      store.commitRevision(
        commitInput({ turnId: 'turn-2', parentRevisionId: null, files: editedFiles })
      )
    ).rejects.toBeInstanceOf(RevisionConflictError);
    expect(revisionRepository.headRevisionIdByProject.get('project-1')).toBe(first.revisionId);
  });

  test('TP23 a commit naming a parent while the project has no HEAD is a conflict', async () => {
    const { revisionRepository, store } = createStoreWithFakes();
    const first = await store.commitRevision(commitInput());
    revisionRepository.setProjectHead('project-1', null);

    await expect(
      store.commitRevision(
        commitInput({ turnId: 'turn-2', parentRevisionId: first.revisionId, files: editedFiles })
      )
    ).rejects.toBeInstanceOf(RevisionConflictError);
    expect(revisionRepository.headRevisionIdByProject.get('project-1')).toBeNull();
  });

  test('TP23 a commit for a project with no row is a conflict', async () => {
    const { revisionRepository, store } = createStoreWithFakes();

    await expect(
      store.commitRevision(commitInput({ projectId: 'project-without-row' }))
    ).rejects.toBeInstanceOf(RevisionConflictError);
    expect(await revisionRepository.findRevisionByTurnId('turn-1')).toBeNull();
  });

  // TP22 (R3, R9)
  test('TP22 a parent revision from another project is not found and nothing is written', async () => {
    const { blobStorage, revisionRepository, store } = createStoreWithFakes();
    const otherProjectRevision = await store.commitRevision(
      commitInput({ projectId: 'project-2', turnId: 'turn-other' })
    );
    const blobCountBefore = blobStorage.objects.size;

    await expect(
      store.commitRevision(
        commitInput({
          turnId: 'turn-2',
          parentRevisionId: otherProjectRevision.revisionId,
          files: editedFiles,
        })
      )
    ).rejects.toBeInstanceOf(RevisionNotFoundError);
    expect(blobStorage.objects.size).toBe(blobCountBefore);
    expect(revisionRepository.headRevisionIdByProject.get('project-1')).toBeNull();
    expect(await revisionRepository.findRevisionByTurnId('turn-2')).toBeNull();
  });

  // TP14 (R5, E6)
  test('TP14 a failing blob write throws before any database row exists', async () => {
    const { blobStorage, revisionRepository, store } = createStoreWithFakes();
    blobStorage.failNextPutWith(new Error('S3 is unavailable'));

    await expect(store.commitRevision(commitInput())).rejects.toThrow('S3 is unavailable');
    expect(await revisionRepository.findRevisionByTurnId('turn-1')).toBeNull();
    expect(revisionRepository.headRevisionIdByProject.get('project-1')).toBeNull();
  });

  // TP27 (R5, E6)
  test('TP27 retrying after a failed manifest write commits revision 1 and leaves the first snapshot orphaned', async () => {
    const { blobStorage, revisionRepository, store } = createStoreWithFakes();
    // The snapshot is written first, so the second upload of the commit is the manifest.
    const writeObjectForReal = blobStorage.putObjectIfAbsent.bind(blobStorage);
    let uploadCount = 0;
    blobStorage.putObjectIfAbsent = async (input) => {
      uploadCount += 1;
      if (uploadCount === 2) throw new Error('manifest upload failed');
      return writeObjectForReal(input);
    };

    await expect(store.commitRevision(commitInput())).rejects.toThrow('manifest upload failed');
    const orphanKeys = [...blobStorage.objects.keys()];
    expect(orphanKeys).toHaveLength(1);
    expect(await revisionRepository.findRevisionByTurnId('turn-1')).toBeNull();

    const retried = await store.commitRevision(commitInput());

    expect(retried.revisionNumber).toBe(1);
    expect(retried.wasAlreadyCommitted).toBe(false);
    expect(retried.snapshotKey).not.toBe(orphanKeys[0]);
    expect(blobStorage.objects.has(orphanKeys[0]!)).toBe(true);
    expect(revisionRepository.headRevisionIdByProject.get('project-1')).toBe(retried.revisionId);
  });
});

describe('StorageBackedRevisionStore loading', () => {
  // TP15 (R9)
  test('TP15 loading a revision returns the committed files', async () => {
    const { store } = createStoreWithFakes();
    const committed = await store.commitRevision(commitInput());

    expect(
      await store.loadRevisionFiles({ projectId: 'project-1', revisionId: committed.revisionId })
    ).toEqual([
      { path: 'package.json', content: '{"name":"todo"}' },
      { path: 'src/App.tsx', content: 'export const App = () => null;' },
    ]);
  });

  // TP15 (R9, E7)
  test('TP15 a corrupted snapshot raises RevisionIntegrityError', async () => {
    const { blobStorage, store } = createStoreWithFakes();
    const committed = await store.commitRevision(commitInput());
    const tamperedXml = JSON.stringify({ files: [], tampered: true });
    blobStorage.objects.set(committed.snapshotKey, Bun.gzipSync(Buffer.from(tamperedXml, 'utf8')));

    const attempt = store.loadRevisionFiles({
      projectId: 'project-1',
      revisionId: committed.revisionId,
    });

    await expect(attempt).rejects.toBeInstanceOf(RevisionIntegrityError);
    await expect(attempt).rejects.toThrow(
      `Revision ${committed.revisionId} failed its integrity check: the stored snapshot does not match its checksum.`
    );
  });

  // TP24 (R9, E7)
  test('TP24 snapshot bytes that are not gzip raise RevisionIntegrityError, not a zlib error', async () => {
    const { blobStorage, store } = createStoreWithFakes();
    const committed = await store.commitRevision(commitInput());
    blobStorage.objects.set(committed.snapshotKey, new TextEncoder().encode('definitely not gzip'));

    await expect(
      store.loadRevisionFiles({ projectId: 'project-1', revisionId: committed.revisionId })
    ).rejects.toBeInstanceOf(RevisionIntegrityError);
  });

  // TP15 (R9, E8)
  test('TP15 a revision id from another project raises RevisionNotFoundError', async () => {
    const { store } = createStoreWithFakes();
    const committed = await store.commitRevision(commitInput());

    const attempt = store.loadRevisionFiles({
      projectId: 'project-2',
      revisionId: committed.revisionId,
    });

    await expect(attempt).rejects.toBeInstanceOf(RevisionNotFoundError);
    await expect(attempt).rejects.toThrow(
      `Revision ${committed.revisionId} was not found in project project-2.`
    );
  });

  // TP16 (R10)
  test('TP16 the manifest loads back with every file, sha256, size and language', async () => {
    const { store } = createStoreWithFakes();
    const committed = await store.commitRevision(commitInput());

    const manifest = await store.loadRevisionManifest({
      projectId: 'project-1',
      revisionId: committed.revisionId,
    });

    expect(manifest).toEqual({
      schema: 'unlovable/manifest@1',
      projectId: 'project-1',
      revisionId: committed.revisionId,
      files: [
        {
          path: 'package.json',
          sha256: calculateSha256Hex('{"name":"todo"}'),
          bytes: 15,
          language: 'json',
        },
        {
          path: 'src/App.tsx',
          sha256: calculateSha256Hex('export const App = () => null;'),
          bytes: 30,
          language: 'tsx',
        },
      ],
    });
  });

  test('a stored manifest that is not JSON raises RevisionIntegrityError', async () => {
    const { blobStorage, store } = createStoreWithFakes();
    const committed = await store.commitRevision(commitInput());
    blobStorage.objects.set(committed.manifestKey, new TextEncoder().encode('{not json'));

    const attempt = store.loadRevisionManifest({
      projectId: 'project-1',
      revisionId: committed.revisionId,
    });

    await expect(attempt).rejects.toBeInstanceOf(RevisionIntegrityError);
    await expect(attempt).rejects.toThrow(
      `Revision ${committed.revisionId} failed its integrity check: the stored manifest is not valid manifest JSON.`
    );
  });

  test('a stored manifest with the wrong shape raises RevisionIntegrityError instead of loading', async () => {
    const { blobStorage, store } = createStoreWithFakes();
    const committed = await store.commitRevision(commitInput());
    const wrongShape = {
      schema: 'unlovable/manifest@1',
      projectId: 'project-1',
      revisionId: committed.revisionId,
      files: [{ path: 'src/App.tsx', sha256: 'not-a-hash', bytes: -1 }],
    };
    blobStorage.objects.set(
      committed.manifestKey,
      new TextEncoder().encode(JSON.stringify(wrongShape))
    );

    await expect(
      store.loadRevisionManifest({ projectId: 'project-1', revisionId: committed.revisionId })
    ).rejects.toBeInstanceOf(RevisionIntegrityError);
  });

  test('a stored manifest with an unknown schema version raises RevisionIntegrityError', async () => {
    const { blobStorage, store } = createStoreWithFakes();
    const committed = await store.commitRevision(commitInput());
    blobStorage.objects.set(
      committed.manifestKey,
      new TextEncoder().encode(JSON.stringify({ schema: 'unlovable/manifest@2', files: [] }))
    );

    await expect(
      store.loadRevisionManifest({ projectId: 'project-1', revisionId: committed.revisionId })
    ).rejects.toBeInstanceOf(RevisionIntegrityError);
  });

  // TP16 (R10, E9)
  test('TP16 the root revision has no patch and a child revision loads its patch text', async () => {
    const { store } = createStoreWithFakes();
    const root = await store.commitRevision(commitInput());
    const child = await store.commitRevision(
      commitInput({ turnId: 'turn-2', parentRevisionId: root.revisionId, files: editedFiles })
    );

    expect(
      await store.loadRevisionPatch({ projectId: 'project-1', revisionId: root.revisionId })
    ).toBeNull();
    expect(
      await store.loadRevisionPatch({ projectId: 'project-1', revisionId: child.revisionId })
    ).toBe('changed src/App.tsx\n');
  });

  // TP16 (R11)
  test('TP16 saving a turn transcript twice returns the same key and keeps the first XML', async () => {
    const { blobStorage, store } = createStoreWithFakes();
    const transcriptInput = {
      projectId: 'project-1',
      threadId: 'thread-1',
      turnId: 'turn-1',
      xml: '<turn id="turn-1">first</turn>',
    };

    const firstKey = await store.saveTurnTranscriptXml(transcriptInput);
    const secondKey = await store.saveTurnTranscriptXml({
      ...transcriptInput,
      xml: '<turn id="turn-1">second</turn>',
    });

    const expectedKey = buildTurnTranscriptKey({
      prefix: keyPrefix,
      projectId: 'project-1',
      threadId: 'thread-1',
      turnId: 'turn-1',
    });
    expect(firstKey).toBe(expectedKey);
    expect(secondKey).toBe(expectedKey);
    expect(readBlobAsText(blobStorage, expectedKey)).toBe('<turn id="turn-1">first</turn>');
  });
});
