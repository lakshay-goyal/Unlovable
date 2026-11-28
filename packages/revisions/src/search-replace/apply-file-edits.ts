// Stub: built by spec 04 of feature 001-architecture-revamp.
import type { FileEdit } from '@repo/artifact-xml';
import { NotImplementedYetError } from '@repo/types';

import type { ApplyFileEditsResult, RevisionFile } from '../revision-types';

export function applyFileEditsToFiles(_input: {
  baseFiles: RevisionFile[];
  edits: FileEdit[];
  fuzzyMinimumSimilarity: number;
}): ApplyFileEditsResult {
  throw new NotImplementedYetError('applyFileEditsToFiles', 'spec 04');
}
