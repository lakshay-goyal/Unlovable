import type { TechStack } from '../../../../index';
import type { RevisionFile } from '../../../../project-revisions/revision-types';

export type StarterAppBuildResult = {
  files: RevisionFile[];
  droppedUnsafePaths: string[];
  starterFileCount: number;
};

export type GeneratedFile = { path: string; content: string };
export type BuildFullAppFiles = (input: {
  techStack: TechStack;
  generatedFiles: GeneratedFile[];
}) => Promise<StarterAppBuildResult>;
