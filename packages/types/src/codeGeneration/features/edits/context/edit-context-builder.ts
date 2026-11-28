import type { RevisionFile } from '../../../../revisions/revision-types';
import type { ContextSnippet } from './context-source-provider';

export type EditContext = {
  repositoryMapText: string;
  editableFiles: RevisionFile[];
  extraSnippets: ContextSnippet[];
  contextFilePaths: string[];
  usedCharacters: number;
};
