import type { EditMatchStrategy } from '../revision-types';

export type PatchEditResult =
  | { status: 'applied'; content: string; strategy: EditMatchStrategy }
  | {
      status: 'failed';
      reason: 'search_not_found' | 'search_ambiguous';
      failedBlockIndex: number;
    };
