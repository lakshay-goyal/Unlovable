// The result every matcher returns for one SEARCH/REPLACE block.
// `startIndex` and `endIndex` are character offsets in the file content; the
// caller builds the new content with
// fileContent.slice(0, startIndex) + replacementText + fileContent.slice(endIndex).
import type { EditMatchStrategy } from '../revision-types';

export type BlockMatch =
  | {
      status: 'found';
      startIndex: number;
      endIndex: number;
      replacementText: string;
      strategy: EditMatchStrategy;
    }
  | { status: 'ambiguous' }
  | { status: 'not_found' };
