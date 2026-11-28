// Stub: built by spec 04 of feature 001-architecture-revamp.
import { NotImplementedYetError } from '@repo/types';

import type { RevisionFile } from './revision-types';

export function createUnifiedPatchBetweenFileSets(_input: {
  baseFiles: RevisionFile[];
  nextFiles: RevisionFile[];
}): { patchText: string; changedPaths: string[] } {
  throw new NotImplementedYetError('createUnifiedPatchBetweenFileSets', 'spec 04');
}
