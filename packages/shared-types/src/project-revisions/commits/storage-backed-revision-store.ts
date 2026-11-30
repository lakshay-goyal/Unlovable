import type { RevisionSnapshotCodec } from './revision-commit-parts';
import type { RevisionRepository } from '../repository/revision-repository';
import type { RevisionFile } from '../revision-types';
import type { BlobStorage } from '../storage/blob-storage';

export type Clock = { now(): Date };

export type CreatePatch = (input: { baseFiles: RevisionFile[]; nextFiles: RevisionFile[] }) => {
  patchText: string;
  changedPaths: string[];
};

export type RevisionLocation = { projectId: string; revisionId: string };

export type StorageBackedRevisionStoreDependencies = {
  blobStorage: BlobStorage;
  revisionRepository: RevisionRepository;
  keyPrefix: string;
  snapshotCodec?: RevisionSnapshotCodec;
  createPatch?: CreatePatch;
  getLanguage?: (path: string) => string;
  clock?: Clock;
};
