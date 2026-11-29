import type { ChunkKind } from '../component-library-document-types';

export interface RawBlock {
  kind: ChunkKind;
  content: string;
}

export interface RawChunk {
  kind: ChunkKind;
  content: string;
}
