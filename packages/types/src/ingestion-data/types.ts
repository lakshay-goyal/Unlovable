/**
 * Shared domain types for the ingestion pipeline:
 * load → chunk → embed → store.
 */

/** A markdown document discovered in the data corpus. */
export interface SourceDocument {
  /** Absolute path on disk. */
  absolutePath: string;
  /** Path relative to the data root, POSIX separators (stable id across machines). */
  relativePath: string;
  /** Top-level folder under the data root, e.g. `Components`. Drives the collection. */
  category: string;
  /**
   * Folder segments between the category and the file, joined by `/`.
   * e.g. `data/Components/HeroSection/1.md` → `HeroSection`. May be empty.
   */
  subcategory: string;
  /** File name without extension, e.g. `1`. */
  fileName: string;
  /** Human title: first markdown heading if present, else the file name. */
  title: string;
  /** Raw markdown contents. */
  content: string;
}

/** Metadata attached to every chunk and stored as the Qdrant point payload. */
export interface ChunkMetadata {
  category: string;
  subcategory: string;
  source: string;
  fileName: string;
  title: string;
  chunkIndex: number;
  /** Total chunks produced for the parent document. */
  chunkCount: number;
  /** `text` for prose, `code` for fenced code blocks. */
  kind: ChunkKind;
  charCount: number;
}

export type ChunkKind = 'text' | 'code';

/** A chunk of a document, ready to embed. */
export interface DocumentChunk {
  /** Deterministic point id (stable across re-ingests for idempotent upserts). */
  id: string;
  content: string;
  metadata: ChunkMetadata;
}

/** A chunk plus its embedding vector. */
export interface EmbeddedChunk extends DocumentChunk {
  vector: number[];
}

/** Summary returned after an ingestion run. */
export interface IngestionStats {
  documents: number;
  chunks: number;
  collections: Record<string, number>;
  vectorSize: number;
  durationMs: number;
}
