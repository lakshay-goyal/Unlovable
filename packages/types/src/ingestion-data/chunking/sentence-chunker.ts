import type { ChunkKind } from '../types';

export interface RawBlock {
  kind: ChunkKind;
  content: string;
}

export interface RawChunk {
  kind: ChunkKind;
  content: string;
}
