export type CdataReadResult =
  | { status: 'closed'; content: string; endIndex: number } // endIndex = first index after the closing tag
  | { status: 'not_closed_yet' };

/**
 * Where a streamed read stopped when the element was not closed yet. `content`
 * is the decided content before `pieceStartIndex` (raw, not yet entity-decoded,
 * for a plain-text body); the text from `pieceStartIndex` to `searchFromIndex`
 * is content too; the search for the end continues at `searchFromIndex`.
 */
export type CdataResumeState = {
  mode: 'cdata' | 'plain';
  content: string;
  pieceStartIndex: number;
  searchFromIndex: number;
};

export type ResumableCdataReadResult =
  | { status: 'closed'; content: string; endIndex: number }
  | { status: 'not_closed_yet'; resumeState: CdataResumeState | null };
