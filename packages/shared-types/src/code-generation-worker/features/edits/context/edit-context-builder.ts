import type { ContextSnippet, EditContextRequest } from './context-source-provider';
import type { RevisionFile } from '../../../../project-revisions/revision-types';

export type EditContext = {
  repositoryMapText: string;
  editableFiles: RevisionFile[];
  extraSnippets: ContextSnippet[];
  contextFilePaths: string[];
  usedCharacters: number;
};

export interface EditContextBuilderContract {
  buildEditContext(request: EditContextRequest): Promise<EditContext>;
}
