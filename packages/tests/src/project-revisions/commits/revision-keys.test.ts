import { describe, expect, test } from 'bun:test';

import {
  buildRevisionManifestKey,
  buildRevisionPatchKey,
  buildRevisionSnapshotKey,
  buildTurnTranscriptKey,
} from '@repo/project-revisions/src/commits/revision-keys.ts';

describe('revision storage keys', () => {
  const revisionKeyInput = { prefix: 'projects', projectId: 'project-1', revisionId: 'revision-9' };

  // TP01 (R5)
  test('TP01 snapshot, manifest and patch keys sit under the revision folder of the project', () => {
    expect(buildRevisionSnapshotKey(revisionKeyInput)).toBe(
      'projects/project-1/revisions/revision-9/snapshot.xml.gz'
    );
    expect(buildRevisionManifestKey(revisionKeyInput)).toBe(
      'projects/project-1/revisions/revision-9/manifest.json'
    );
    expect(buildRevisionPatchKey(revisionKeyInput)).toBe(
      'projects/project-1/revisions/revision-9/patch.diff'
    );
  });

  test('TP01 the turn transcript key sits under the thread of the project', () => {
    expect(
      buildTurnTranscriptKey({
        prefix: 'custom',
        projectId: 'project-1',
        threadId: 'thread-2',
        turnId: 'turn-3',
      })
    ).toBe('custom/project-1/threads/thread-2/turns/turn-3.xml');
  });
});
