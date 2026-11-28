// Stub: built by spec 03 of feature 001-architecture-revamp. The factory returns a placeholder
// (not a throw) because production modules call it at import time.
import { NotImplementedYetError } from '@repo/types';

import type { RevisionStore } from './revision-types';

export function createRevisionStoreFromEnvironment(): RevisionStore {
  const notYet = (method: string) => async () => {
    throw new NotImplementedYetError(`RevisionStore.${method}`, 'spec 03');
  };
  return {
    commitRevision: notYet('commitRevision'),
    loadRevisionFiles: notYet('loadRevisionFiles'),
    loadRevisionManifest: notYet('loadRevisionManifest'),
    loadRevisionPatch: notYet('loadRevisionPatch'),
    saveTurnTranscriptXml: notYet('saveTurnTranscriptXml'),
  };
}
