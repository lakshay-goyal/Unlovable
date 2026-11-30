// Test helper: reads one SEARCH/REPLACE fixture JSON file from this folder.
// Each fixture is a small, real-looking case the edit engine must handle
// (see spec 04 § Changes item 11). Only tests import this file.
// Test helper: reads one SEARCH/REPLACE fixture JSON file from this folder.
// Each fixture is a small, real-looking case the edit engine must handle
// (see spec 04 § Changes item 11). Only tests import this file.
// Test helper: reads one SEARCH/REPLACE fixture JSON file from this folder.
// Each fixture is a small, real-looking case the edit engine must handle
// (see spec 04 § Changes item 11). Only tests import this file.
// Test helper: reads one SEARCH/REPLACE fixture JSON file from this folder.
// Each fixture is a small, real-looking case the edit engine must handle
// (see spec 04 § Changes item 11). Only tests import this file.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export type SearchReplaceFixture = {
  description: string;
  baseFile: string;
  blocks: { search: string; replace: string }[];
  expectedContent?: string;
  expectedFailure?: 'search_not_found' | 'search_ambiguous';
};

export type SearchReplaceFixtureName =
  | 'indentation-drift'
  | 'trailing-space-drift'
  | 'ambiguous-anchor'
  | 'near-miss-typo'
  | 'block-order-dependency'
  | 'tabs-file'
  | 'crlf-file';

export function loadSearchReplaceFixture(name: SearchReplaceFixtureName): SearchReplaceFixture {
  const fixturePath = join(import.meta.dir, `${name}.json`);
  return JSON.parse(readFileSync(fixturePath, 'utf8')) as SearchReplaceFixture;
}

/** Applies a found BlockMatch the way the spec's Contracts say callers do. */
export function applyFoundMatchToContent(input: {
  fileContent: string;
  startIndex: number;
  endIndex: number;
  replacementText: string;
}): string {
  return (
    input.fileContent.slice(0, input.startIndex) +
    input.replacementText +
    input.fileContent.slice(input.endIndex)
  );
}
