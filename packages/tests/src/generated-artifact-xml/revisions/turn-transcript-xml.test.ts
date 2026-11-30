import { describe, expect, test } from 'bun:test';

import { serializeTurnTranscriptXml } from '@repo/generated-artifact-xml/src/revisions/turn-transcript-xml.ts';
import {
  readCdataContentUntilClosingTag,
  readXmlAttributes,
} from '@repo/generated-artifact-xml/src/shared/xml-scanner.ts';

import type { TurnTranscriptXmlInput } from '@repo/shared-types/generated-artifact-xml/artifact-xml-types';

const RAW_MODEL_OUTPUT =
  '<edits base="rev_1">\n' +
  '  <edit path="src/grid.ts" op="patch"><![CDATA[\n' +
  '<<<<<<< SEARCH\n' +
  'const isAbove = matrix[a[i]] > 0;\n' +
  '=======\n' +
  'const isAbove = matrix[a[i]]>0;\n' +
  '>>>>>>> REPLACE\n' +
  ']]></edit>\n' +
  '</edits>';

function buildTranscriptInput(
  overrides: Partial<TurnTranscriptXmlInput> = {}
): TurnTranscriptXmlInput {
  return {
    turnId: 'turn_1',
    threadId: 'thread_1',
    kind: 'edit',
    baseRevisionId: 'rev_1',
    resultRevisionId: null,
    userMessage: 'Make `matrix[a[i]]>0` work ]]> and keep "quotes" & <tags>.',
    contextFilePaths: ['src/grid.ts', 'src/main.ts'],
    model: 'anthropic/claude-sonnet-5-5',
    promptVersion: 'edit-v1',
    rawModelOutput: RAW_MODEL_OUTPUT,
    summary: null,
    editOutcomes: [
      { path: 'src/grid.ts', status: 'applied', detail: 'Applied 1 block ]]> exactly.' },
      { path: 'src/missing.ts', status: 'failed', detail: 'SEARCH text not found.' },
    ],
    ...overrides,
  };
}

// Reads the text inside the first <tagName ...> element with the shared scanner.
function readElementText(xml: string, tagName: string, searchFromIndex = 0): string {
  // Skip longer names that share the prefix, such as <outcomes> when looking for <outcome>.
  let openingTagStartIndex = xml.indexOf(`<${tagName}`, searchFromIndex);
  while (/[A-Za-z]/.test(xml[openingTagStartIndex + tagName.length + 1] ?? '')) {
    openingTagStartIndex = xml.indexOf(`<${tagName}`, openingTagStartIndex + 1);
  }
  const contentStartIndex = xml.indexOf('>', openingTagStartIndex) + 1;
  const result = readCdataContentUntilClosingTag({
    text: xml,
    startIndex: contentStartIndex,
    closingTagName: tagName,
  });
  if (result.status !== 'closed') {
    throw new Error(`<${tagName}> did not close`);
  }
  return result.content;
}

function readElementAttributes(xml: string, tagName: string, searchFromIndex = 0) {
  const openingTagStartIndex = xml.indexOf(`<${tagName} `, searchFromIndex);
  let openingTagEndIndex = xml.indexOf('>', openingTagStartIndex);
  if (xml[openingTagEndIndex - 1] === '/') {
    openingTagEndIndex -= 1;
  }
  return readXmlAttributes(
    xml.slice(openingTagStartIndex + tagName.length + 1, openingTagEndIndex)
  );
}

describe('serializeTurnTranscriptXml', () => {
  // TP19 (R15, E13)
  test('TP19 user message and model output containing ]]> read back exactly through the scanner', () => {
    const input = buildTranscriptInput();

    const xml = serializeTurnTranscriptXml(input);

    expect(readElementText(xml, 'user')).toBe(input.userMessage);
    expect(readElementText(xml, 'output')).toBe(RAW_MODEL_OUTPUT);
    expect(readElementText(xml, 'summary')).toBe('');
  });

  // TP19 (R15)
  test('TP19 turn, context, assistant and outcome attributes are written with empty text for nulls', () => {
    const xml = serializeTurnTranscriptXml(buildTranscriptInput());

    expect(readElementAttributes(xml, 'turn')).toEqual({
      id: 'turn_1',
      thread: 'thread_1',
      kind: 'edit',
      base: 'rev_1',
      result: '',
    });
    expect(readElementAttributes(xml, 'context')).toEqual({ files: 'src/grid.ts,src/main.ts' });
    expect(readElementAttributes(xml, 'assistant')).toEqual({
      model: 'anthropic/claude-sonnet-5-5',
      promptVersion: 'edit-v1',
    });

    const secondOutcomeIndex = xml.indexOf('<outcome ', xml.indexOf('<outcome ') + 1);
    expect(readElementAttributes(xml, 'outcome')).toEqual({
      path: 'src/grid.ts',
      status: 'applied',
    });
    expect(readElementText(xml, 'outcome')).toBe('Applied 1 block ]]> exactly.');
    expect(readElementAttributes(xml, 'outcome', secondOutcomeIndex)).toEqual({
      path: 'src/missing.ts',
      status: 'failed',
    });
    expect(readElementText(xml, 'outcome', secondOutcomeIndex)).toBe('SEARCH text not found.');
  });

  // TP19 (R15)
  test('TP19 a summary is written inside its own CDATA', () => {
    const xml = serializeTurnTranscriptXml(
      buildTranscriptInput({
        summary: 'Fixed the grid ]]> check.',
        model: null,
        promptVersion: null,
      })
    );

    expect(readElementText(xml, 'summary')).toBe('Fixed the grid ]]> check.');
    expect(readElementAttributes(xml, 'assistant')).toEqual({ model: '', promptVersion: '' });
  });
});
