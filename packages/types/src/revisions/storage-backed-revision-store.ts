import type { RevisionFile } from './revision-types';

export type Clock = { now(): Date };

export type CreatePatch = (input: { baseFiles: RevisionFile[]; nextFiles: RevisionFile[] }) => {
  patchText: string;
  changedPaths: string[];
};

export type RevisionLocation = { projectId: string; revisionId: string };
