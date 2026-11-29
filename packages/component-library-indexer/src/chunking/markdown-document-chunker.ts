import {
  CHUNK_CODE_WINDOW_CHARS,
  CHUNK_MAX_CHARS,
  CHUNK_MIN_CHARS,
  CHUNK_OVERLAP_SENTENCES,
} from '../config/component-indexing-config';
import { createDeterministicChunkId } from '../identifiers/document-chunk-identifiers';

import type {
  RawBlock,
  RawChunk,
} from '@repo/shared-types/component-library-indexer/chunking/markdown-document-chunker';
import type {
  DocumentChunk,
  SourceDocument,
} from '@repo/shared-types/component-library-indexer/component-library-document-types';

/**
 * Split markdown into text/code blocks. Fenced code blocks (``` or ~~~) are kept
 * intact so code is never sentence-split mid-statement.
 */
function splitBlocks(markdown: string): RawBlock[] {
  const blocks: RawBlock[] = [];
  const lines = markdown.split('\n');

  let textBuffer: string[] = [];
  let codeBuffer: string[] = [];
  let inCode = false;
  let fence = '';

  const flushText = () => {
    if (textBuffer.length) {
      blocks.push({ kind: 'text', content: textBuffer.join('\n') });
      textBuffer = [];
    }
  };
  const flushCode = () => {
    if (codeBuffer.length) {
      blocks.push({ kind: 'code', content: codeBuffer.join('\n') });
      codeBuffer = [];
    }
  };

  for (const line of lines) {
    const fenceMatch = line.match(/^\s*(```|~~~)/);

    if (!inCode && fenceMatch?.[1]) {
      flushText();
      inCode = true;
      fence = fenceMatch[1];
      codeBuffer.push(line);
    } else if (inCode && line.trim().startsWith(fence)) {
      codeBuffer.push(line);
      flushCode();
      inCode = false;
      fence = '';
    } else if (inCode) {
      codeBuffer.push(line);
    } else {
      textBuffer.push(line);
    }
  }

  // Handle an unterminated code fence at EOF gracefully.
  flushText();
  flushCode();

  return blocks;
}

/**
 * Break a prose block into sentence-level units. Markdown structural lines
 * (headings, list items, blockquotes, table rows) are preserved as whole units.
 */
function splitSentences(text: string): string[] {
  const units: string[] = [];

  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line) {
      continue;
    }

    if (/^(#{1,6}\s|[-*+]\s|\d+[.)]\s|>\s|\|)/.test(line)) {
      units.push(line);
      continue;
    }

    for (const part of line.split(/(?<=[.!?:])\s+(?=[A-Z0-9"'`(])/)) {
      const sentence = part.trim();
      if (sentence) {
        units.push(sentence);
      }
    }
  }

  return units;
}

/** Greedily pack sentence units into chunks, overlapping a few sentences for context. */
function packSentences(units: string[]): string[] {
  const chunks: string[] = [];
  let current: string[] = [];
  let currentLength = 0;

  for (const unit of units) {
    const addedLength = unit.length + 1;

    if (currentLength + addedLength > CHUNK_MAX_CHARS && current.length) {
      chunks.push(current.join('\n'));
      const overlap = CHUNK_OVERLAP_SENTENCES > 0 ? current.slice(-CHUNK_OVERLAP_SENTENCES) : [];
      current = [...overlap];
      currentLength = overlap.reduce((sum, u) => sum + u.length + 1, 0);
    }

    current.push(unit);
    currentLength += addedLength;
  }

  if (current.length) {
    chunks.push(current.join('\n'));
  }

  return chunks;
}

/** Split an oversized code block into line-aligned windows. */
function windowCode(code: string): string[] {
  if (code.length <= CHUNK_CODE_WINDOW_CHARS) {
    return [code];
  }

  const windows: string[] = [];
  let current: string[] = [];
  let currentLength = 0;

  for (const line of code.split('\n')) {
    const addedLength = line.length + 1;

    if (currentLength + addedLength > CHUNK_CODE_WINDOW_CHARS && current.length) {
      windows.push(current.join('\n'));
      current = [];
      currentLength = 0;
    }

    current.push(line);
    currentLength += addedLength;
  }

  if (current.length) {
    windows.push(current.join('\n'));
  }

  return windows;
}

/** Produce ordered raw chunks (prose packed, code windowed) for a document. */
function buildRawChunks(markdown: string): RawChunk[] {
  const blocks = splitBlocks(markdown);
  const rawChunks: RawChunk[] = [];
  let proseUnits: string[] = [];

  const flushProse = () => {
    if (!proseUnits.length) {
      return;
    }
    for (const content of packSentences(proseUnits)) {
      rawChunks.push({ kind: 'text', content });
    }
    proseUnits = [];
  };

  for (const block of blocks) {
    if (block.kind === 'text') {
      proseUnits.push(...splitSentences(block.content));
      continue;
    }

    // Code boundary: flush accumulated prose first to keep overlap contiguous.
    flushProse();
    for (const content of windowCode(block.content)) {
      rawChunks.push({ kind: 'code', content });
    }
  }

  flushProse();
  return rawChunks;
}

/**
 * Chunk a single document into embeddable {@link DocumentChunk}s. Tiny prose
 * fragments are dropped as noise; code chunks are always kept. Chunk ids are
 * deterministic so re-ingestion upserts in place.
 */
export function splitMarkdownDocumentIntoChunks(doc: SourceDocument): DocumentChunk[] {
  const rawChunks = buildRawChunks(doc.content).filter(
    (chunk) => chunk.kind === 'code' || chunk.content.length >= CHUNK_MIN_CHARS
  );

  return rawChunks.map((chunk, index) => ({
    id: createDeterministicChunkId(`${doc.relativePath}#${index}`),
    content: chunk.content,
    metadata: {
      category: doc.category,
      subcategory: doc.subcategory,
      source: doc.relativePath,
      fileName: doc.fileName,
      title: doc.title,
      chunkIndex: index,
      chunkCount: rawChunks.length,
      kind: chunk.kind,
      charCount: chunk.content.length,
    },
  }));
}

/** Chunk many documents in order. */
export function splitMarkdownDocumentsIntoChunks(docs: SourceDocument[]): DocumentChunk[] {
  return docs.flatMap(splitMarkdownDocumentIntoChunks);
}
