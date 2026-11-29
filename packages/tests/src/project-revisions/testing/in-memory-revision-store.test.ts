import { describe, expect, test } from 'bun:test';

import { InMemoryRevisionStore } from './index';

import type { CommitRevisionInput } from '@repo/shared-types/project-revisions/revision-types';

function commitInput(overrides: Partial<CommitRevisionInput>): CommitRevisionInput {
  return {
    projectId: 'project-1',
    turnId: 'turn-1',
    parentRevisionId: null,
    source: 'create',
    techStack: 'reactjs',
    title: 'Todo',
    files: [],
    ...overrides,
  };
}

describe('InMemoryRevisionStore', () => {
  // TP17 (R8)
  test('TP17 a first commit numbers the revision 1 and lists every file as changed', async () => {
    const store = new InMemoryRevisionStore();

    const committed = await store.commitRevision(
      commitInput({
        files: [
          { path: 'src/b.ts', content: 'b' },
          { path: 'src/a.ts', content: 'a' },
        ],
      })
    );

    expect(committed.revisionId).toBe('rev_1');
    expect(committed.revisionNumber).toBe(1);
    expect(committed.fileCount).toBe(2);
    expect(committed.changedPaths).toEqual(['src/a.ts', 'src/b.ts']);
    expect(committed.patchKey).toBeNull();
    expect(committed.wasAlreadyCommitted).toBe(false);
    expect(store.headRevisionIdByProject.get('project-1')).toBe('rev_1');
  });

  test('TP17 a child commit reports added, removed and changed paths against its parent', async () => {
    const store = new InMemoryRevisionStore();
    await store.commitRevision(
      commitInput({
        files: [
          { path: 'keep.ts', content: 'same' },
          { path: 'change.ts', content: 'old' },
          { path: 'remove.ts', content: 'gone' },
        ],
      })
    );

    const child = await store.commitRevision(
      commitInput({
        turnId: 'turn-2',
        parentRevisionId: 'rev_1',
        source: 'edit',
        files: [
          { path: 'keep.ts', content: 'same' },
          { path: 'change.ts', content: 'new' },
          { path: 'add.ts', content: 'added' },
        ],
      })
    );

    expect(child.revisionId).toBe('rev_2');
    expect(child.revisionNumber).toBe(2);
    expect(child.changedPaths).toEqual(['add.ts', 'change.ts', 'remove.ts']);
    expect(await store.loadRevisionFiles({ projectId: 'project-1', revisionId: 'rev_2' })).toEqual(
      expect.arrayContaining([{ path: 'change.ts', content: 'new' }])
    );
    expect(store.headRevisionIdByProject.get('project-1')).toBe('rev_2');
  });

  test('TP17 a repeated turn id returns the first result with wasAlreadyCommitted true', async () => {
    const store = new InMemoryRevisionStore();
    const input = commitInput({ files: [{ path: 'a.ts', content: 'a' }] });

    const first = await store.commitRevision(input);
    const second = await store.commitRevision(input);

    expect(second.revisionId).toBe(first.revisionId);
    expect(second.revisionNumber).toBe(first.revisionNumber);
    expect(second.wasAlreadyCommitted).toBe(true);
    expect(store.headRevisionIdByProject.get('project-1')).toBe(first.revisionId);
  });

  test('TP17 revision numbers increase per project, ids per instance', async () => {
    const store = new InMemoryRevisionStore();

    await store.commitRevision(commitInput({ files: [{ path: 'a.ts', content: 'a' }] }));
    const otherProject = await store.commitRevision(
      commitInput({
        projectId: 'project-2',
        turnId: 'turn-9',
        files: [{ path: 'a.ts', content: 'a' }],
      })
    );

    expect(otherProject.revisionId).toBe('rev_2');
    expect(otherProject.revisionNumber).toBe(1);
  });

  test('TP17 failNextCommitWith rejects exactly one commit', async () => {
    const store = new InMemoryRevisionStore();
    store.failNextCommitWith(new Error('storage down'));

    await expect(
      store.commitRevision(commitInput({ files: [{ path: 'a.ts', content: 'a' }] }))
    ).rejects.toThrow('storage down');
    const retried = await store.commitRevision(
      commitInput({ files: [{ path: 'a.ts', content: 'a' }] })
    );
    expect(retried.wasAlreadyCommitted).toBe(false);
  });
});
