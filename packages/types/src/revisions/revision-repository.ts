import type { RevisionSource } from '../projects';

export type NewRevisionValues = {
  id: string;
  projectId: string;
  parentRevisionId: string | null;
  turnId: string;
  source: RevisionSource;
  snapshotKey: string;
  manifestKey: string;
  patchKey: string | null;
  sha256: string;
  bytes: number;
  fileCount: number;
};
