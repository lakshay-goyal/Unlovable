import { describe, expect, test } from 'bun:test';

import { applyFileEditsToFiles } from '@repo/project-revisions/src/search-replace/apply-file-edits.ts';
import { findWhitespaceTolerantMatch } from '@repo/project-revisions/src/search-replace/whitespace-tolerant-matcher.ts';

import {
  applyFoundMatchToContent,
  loadSearchReplaceFixture,
  type SearchReplaceFixtureName,
} from './__fixtures__/load-search-replace-fixture';

function applyWhitespaceMatch(input: { fileContent: string; search: string; replace: string }): {
  strategy: string | null;
  content: string | null;
} {
  const match = findWhitespaceTolerantMatch(input);
  if (match.status !== 'found') return { strategy: null, content: null };
  return {
    strategy: match.strategy,
    content: applyFoundMatchToContent({ fileContent: input.fileContent, ...match }),
  };
}

function applyFixtureThroughWhitespaceMatcher(name: SearchReplaceFixtureName): {
  strategy: string | null;
  content: string | null;
  expectedContent: string | undefined;
} {
  const fixture = loadSearchReplaceFixture(name);
  const block = fixture.blocks[0]!;
  const result = applyWhitespaceMatch({
    fileContent: fixture.baseFile,
    search: block.search,
    replace: block.replace,
  });
  return { ...result, expectedContent: fixture.expectedContent };
}

describe('findWhitespaceTolerantMatch', () => {
  // TP04 (R3, E1)
  test('TP04 a SEARCH copied with 2-space indent matches a 4-space file and is re-indented to 4', () => {
    const result = applyFixtureThroughWhitespaceMatcher('indentation-drift');

    expect(result.strategy).toBe('whitespace');
    expect(result.content).toBe(result.expectedContent!);
  });

  test('TP04 a tab-indented file gives the replacement tab indentation', () => {
    const result = applyFixtureThroughWhitespaceMatcher('tabs-file');

    expect(result.strategy).toBe('whitespace');
    expect(result.content).toBe(result.expectedContent!);
  });

  // TP05 (R3)
  test('TP05 trailing spaces in the file do not stop a match', () => {
    const result = applyFixtureThroughWhitespaceMatcher('trailing-space-drift');

    expect(result.strategy).toBe('whitespace');
    expect(result.content).toBe(result.expectedContent!);
  });

  // TP05 (R3, E10)
  test('TP05 a CRLF file matches an LF SEARCH by trimmed lines', () => {
    const fixture = loadSearchReplaceFixture('crlf-file');
    const block = fixture.blocks[0]!;

    const match = findWhitespaceTolerantMatch({
      fileContent: fixture.baseFile,
      search: block.search,
      replace: block.replace,
    });

    expect(match.status).toBe('found');
    if (match.status !== 'found') return;
    expect(match.strategy).toBe('whitespace');
  });

  test('TP05 a CRLF file edited through the engine comes back as the LF expected content', () => {
    const fixture = loadSearchReplaceFixture('crlf-file');

    const result = applyFileEditsToFiles({
      baseFiles: [{ path: 'src/title.tsx', content: fixture.baseFile }],
      edits: [{ operation: 'patch', path: 'src/title.tsx', blocks: fixture.blocks }],
      fuzzyMinimumSimilarity: 0.9,
    });

    expect(result.outcomes[0]).toEqual({
      path: 'src/title.tsx',
      status: 'applied',
      strategy: 'exact',
    });
    expect(result.files).toEqual([{ path: 'src/title.tsx', content: fixture.expectedContent! }]);
  });

  test('TP04 two windows with the same trimmed lines are ambiguous', () => {
    const match = findWhitespaceTolerantMatch({
      fileContent: '  a();\n  b();\n\n    a();\n    b();\n',
      search: 'a();\nb();',
      replace: 'c();',
    });

    expect(match).toEqual({ status: 'ambiguous' });
  });

  // TP17 (R3)
  test('TP17 a SEARCH and REPLACE that both end with a newline add no extra blank line', () => {
    const result = applyWhitespaceMatch({
      fileContent: '    a\n    b\n',
      search: '  a\n  b\n',
      replace: '  x\n  y\n',
    });

    expect(result.strategy).toBe('whitespace');
    expect(result.content).toBe('    x\n    y\n');
  });

  // TP18 (R3)
  test('TP18 a SEARCH starting with a blank line re-indents from its first non-blank line', () => {
    const result = applyWhitespaceMatch({
      fileContent: '    foo()\n    bar()',
      search: '\n  foo()\n  bar()',
      replace: '  foo()\n  baz()',
    });

    expect(result.strategy).toBe('whitespace');
    expect(result.content).toBe('    foo()\n    baz()');
  });
});
