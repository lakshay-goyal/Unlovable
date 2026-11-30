import { describe, expect, test } from 'bun:test';

import {
  decodeXmlEntities,
  escapeXmlAttributeValue,
  readCdataContentUntilClosingTag,
  readXmlAttributes,
} from '@repo/generated-artifact-xml/src/shared/xml-scanner.ts';

describe('readCdataContentUntilClosingTag', () => {
  // TP01 (R1, E1)
  test('TP01 keeps an unescaped ]]> that is followed by more code as file content', () => {
    const text = '<![CDATA[const isAbove = matrix[a[i]]>0;\n]]></boltAction>after';

    const result = readCdataContentUntilClosingTag({
      text,
      startIndex: 0,
      closingTagName: 'boltAction',
    });

    expect(result).toEqual({
      status: 'closed',
      content: 'const isAbove = matrix[a[i]]>0;\n',
      endIndex: text.indexOf('after'),
    });
  });

  // TP01 (R2, E2)
  test('TP01 joins an escaped split CDATA section back into one ]]>', () => {
    const text = '<![CDATA[const marker = "]]]]><![CDATA[>";]]></boltAction>';

    const result = readCdataContentUntilClosingTag({
      text,
      startIndex: 0,
      closingTagName: 'boltAction',
    });

    expect(result).toEqual({
      status: 'closed',
      content: 'const marker = "]]>";',
      endIndex: text.length,
    });
  });

  // TP01 (R1)
  test('TP01 accepts whitespace between the CDATA end and the closing tag, and starts from startIndex', () => {
    const text = '<file path="a.ts">  <![CDATA[first]]>\n  </file><file>';
    const startIndex = text.indexOf('>') + 1;

    const result = readCdataContentUntilClosingTag({ text, startIndex, closingTagName: 'file' });

    expect(result).toEqual({
      status: 'closed',
      content: 'first',
      endIndex: text.indexOf('<file>'),
    });
  });

  // TP01 (R7)
  test('TP01 reads plain text without CDATA up to the closing tag and decodes entities', () => {
    const text = 'Tom &amp; Jerry</title>';

    const result = readCdataContentUntilClosingTag({
      text,
      startIndex: 0,
      closingTagName: 'title',
    });

    expect(result).toEqual({ status: 'closed', content: 'Tom & Jerry', endIndex: text.length });
  });

  // TP02 (R1, R8, E7)
  test.each([
    ['the text stops inside the CDATA', '<![CDATA[export const a = 1;'],
    ['the text stops right after ]]', '<![CDATA[export const a = 1;]]'],
    ['the text stops right after ]]>', '<![CDATA[export const a = 1;]]>'],
    ['the text stops in the whitespace after ]]>', '<![CDATA[export const a = 1;]]>\n  '],
    ['the text stops in the middle of </boltAction', '<![CDATA[export const a = 1;]]></boltAct'],
    ['the text stops in the middle of <![CDATA[', '<![CDATA[const m = "]]]]><![CDA'],
    ['plain text has no closing tag yet', 'npm install'],
  ])('TP02 answers not closed yet when %s', (_scenario, text) => {
    const result = readCdataContentUntilClosingTag({
      text,
      startIndex: 0,
      closingTagName: 'boltAction',
    });

    expect(result).toEqual({ status: 'not_closed_yet' });
  });
});

describe('attribute helpers', () => {
  // TP09 (R7)
  test('TP09 reads double-quoted attributes and decodes their entities', () => {
    expect(
      readXmlAttributes(' type="file" filePath="src/Tom &amp; Jerry.tsx" title="&quot;Hi&quot;"')
    ).toEqual({ type: 'file', filePath: 'src/Tom & Jerry.tsx', title: '"Hi"' });
  });

  // TP09 (R7)
  test('TP09 decodes the five XML entities, decoding &amp; last so &amp;lt; stays &lt;', () => {
    expect(decodeXmlEntities('&quot;a&quot; &apos;b&apos; &lt;c&gt; d &amp; e &amp;lt;')).toBe(
      `"a" 'b' <c> d & e &lt;`
    );
  });

  // TP12 (R9)
  test('TP12 escaping an attribute value and decoding it again gives the original text', () => {
    const original = `Tom & "Jerry's" <Cafe>`;

    const escaped = escapeXmlAttributeValue(original);

    expect(escaped).not.toContain('"');
    expect(escaped).not.toContain('<');
    expect(decodeXmlEntities(escaped)).toBe(original);
  });
});
