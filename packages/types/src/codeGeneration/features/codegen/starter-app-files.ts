import type { RevisionFile } from '../../../revisions/revision-types';

export type StarterAppBuildResult = {
  files: RevisionFile[];
  droppedUnsafePaths: string[];
  starterFileCount: number;
};

export type GeneratedFile = { path: string; content: string };
