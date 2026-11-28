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
