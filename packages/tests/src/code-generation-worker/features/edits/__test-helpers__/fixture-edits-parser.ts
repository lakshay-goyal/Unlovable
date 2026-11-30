/**
 * Test-only stand-in for spec 02's `parseEditsXml`, good enough for the `__fixtures__` replies:
 * `<edits base>`, `<summary>`, `<edit path op>` with CDATA, and SEARCH/REPLACE blocks.
 */

/**
 * Test-only stand-in for spec 02's `parseEditsXml`, good enough for the `__fixtures__` replies:
 * `<edits base>`, `<summary>`, `<edit path op>` with CDATA, and SEARCH/REPLACE blocks.
 */
/**
 * Test-only stand-in for spec 02's `parseEditsXml`, good enough for the `__fixtures__` replies:
 * `<edits base>`, `<summary>`, `<edit path op>` with CDATA, and SEARCH/REPLACE blocks.
 */
/**
 * Test-only stand-in for spec 02's `parseEditsXml`, good enough for the `__fixtures__` replies:
 * `<edits base>`, `<summary>`, `<edit path op>` with CDATA, and SEARCH/REPLACE blocks.
 */
import type {
  FileEdit,
  ParsedEditsResponse,
  SearchReplaceBlock,
} from '@repo/shared-types/generated-artifact-xml/artifact-xml-types';

const EDITS_OPEN_PATTERN = /<edits(?:\s+base="([^"]*)")?\s*>/;
const SUMMARY_PATTERN = /<summary><!\[CDATA\[([\s\S]*?)\]\]><\/summary>/;
const EDIT_PATTERN = /<edit\s+path="([^"]*)"\s+op="([^"]*)"\s*><!\[CDATA\[([\s\S]*?)\]\]><\/edit>/g;
const BLOCK_PATTERN = /<<<<<<< SEARCH\n([\s\S]*?)\n=======\n([\s\S]*?)\n>>>>>>> REPLACE/g;

function parseSearchReplaceBlocks(body: string): SearchReplaceBlock[] {
  return [...body.matchAll(BLOCK_PATTERN)].map((match) => ({
    search: match[1] ?? '',
    replace: match[2] ?? '',
  }));
}

export function parseFixtureEditsXml(xml: string): ParsedEditsResponse {
  const problems: string[] = [];
  const edits: FileEdit[] = [];

  for (const match of xml.matchAll(EDIT_PATTERN)) {
    const path = match[1] ?? '';
    const operation = match[2] ?? '';
    const body = match[3] ?? '';
    if (operation === 'patch') {
      const blocks = parseSearchReplaceBlocks(body);
      if (blocks.length === 0) {
        problems.push(`The patch for ${path} has no SEARCH/REPLACE block; the edit was ignored.`);
        continue;
      }
      edits.push({ operation: 'patch', path, blocks });
    } else if (operation === 'create' || operation === 'rewrite') {
      edits.push({ operation, path, content: body });
    } else if (operation === 'delete') {
      edits.push({ operation: 'delete', path });
    } else {
      problems.push(`Unknown edit operation "${operation}" for ${path}; the edit was ignored.`);
    }
  }

  return {
    baseRevisionId: xml.match(EDITS_OPEN_PATTERN)?.[1] ?? null,
    summary: xml.match(SUMMARY_PATTERN)?.[1]?.trim() ?? null,
    edits,
    isComplete: xml.includes('</edits>'),
    problems,
  };
}

/** Builds a one-file `<edits>` reply with SEARCH/REPLACE blocks, for replies too small for a fixture file. */
export function buildPatchReplyXml(input: {
  summary: string;
  patches: { path: string; blocks: SearchReplaceBlock[] }[];
}): string {
  const editElements = input.patches.map((patch) => {
    const blocks = patch.blocks
      .map((block) => `<<<<<<< SEARCH\n${block.search}\n=======\n${block.replace}\n>>>>>>> REPLACE`)
      .join('\n');
    return `  <edit path="${patch.path}" op="patch"><![CDATA[\n${blocks}\n]]></edit>`;
  });
  return [
    '<edits base="rev_1">',
    `  <summary><![CDATA[${input.summary}]]></summary>`,
    ...editElements,
    '</edits>',
  ].join('\n');
}
