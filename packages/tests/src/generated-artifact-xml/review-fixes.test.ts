// Regression tests for XML parsing review findings F1–F5.

// Regression tests for XML parsing review findings F1–F5.
// Regression tests for XML parsing review findings F1–F5.
// Regression tests for XML parsing review findings F1–F5.
import { describe, expect, test } from 'bun:test';

import { parseBoltArtifactXml } from '@repo/generated-artifact-xml/src/bolt/bolt-artifact-parser.ts';
import { IncrementalBoltArtifactParser } from '@repo/generated-artifact-xml/src/bolt/incremental-bolt-parser.ts';
import { parseEditsXml } from '@repo/generated-artifact-xml/src/edits/edits-xml-parser.ts';
import { readCdataContentWithResumeState } from '@repo/generated-artifact-xml/src/shared/xml-scanner.ts';

describe('F1 (R8, Q6) the open action is not rescanned from its start', () => {
  test('a not-closed CDATA read returns a resume position at the end of the text, past code that contains ]]>', () => {
    const partialText = `<![CDATA[const big = a[b[0]]>1;\n${'x'.repeat(1000)}`;

    const result = readCdataContentWithResumeState({
      text: partialText,
      startIndex: 0,
      closingTagName: 'boltAction',
    });

    expect(result.status).toBe('not_closed_yet');
    if (result.status !== 'not_closed_yet') return;
    // Only the last two characters could still start a `]]>`.
    expect(result.resumeState?.searchFromIndex).toBeGreaterThanOrEqual(partialText.length - 2);
  });

  test('a ]]> that the stream has not decided yet is where the next read resumes', () => {
    const partialText = '<![CDATA[export const a = 1;]]></boltAc';

    const result = readCdataContentWithResumeState({
      text: partialText,
      startIndex: 0,
      closingTagName: 'boltAction',
    });

    expect(result.status).toBe('not_closed_yet');
    if (result.status !== 'not_closed_yet') return;
    expect(result.resumeState?.searchFromIndex).toBe(partialText.indexOf(']]>'));
  });

  test('a read resumed from the returned state gives the same result as a fresh read', () => {
    const fullText =
      `\n<![CDATA[const m = a[i[0]]>0;\n` +
      `const s = "]]]]><![CDATA[>";\n${'x'.repeat(50)}]]></boltAction>trailing`;
    const freshResult = readCdataContentWithResumeState({
      text: fullText,
      startIndex: 0,
      closingTagName: 'boltAction',
    });

    for (let cutIndex = 1; cutIndex < fullText.length; cutIndex += 1) {
      let resumedResult = readCdataContentWithResumeState({
        text: fullText.slice(0, cutIndex),
        startIndex: 0,
        closingTagName: 'boltAction',
      });
      if (resumedResult.status === 'not_closed_yet') {
        resumedResult = readCdataContentWithResumeState({
          text: fullText,
          startIndex: 0,
          closingTagName: 'boltAction',
          resumeFrom: resumedResult.resumeState,
        });
      }
      expect({ cutIndex, resumedResult }).toEqual({ cutIndex, resumedResult: freshResult });
    }
  });

  test('one ~1 MB JSX file pushed in 8-character chunks parses in linear time and matches one-shot parsing', async () => {
    const jsxLine =
      '  return <div className="row">{items.map((item) => <Item key={item} />)}</div>;\n';
    const fileBody = jsxLine.repeat(Math.ceil(960_000 / jsxLine.length));
    const fullText =
      '<boltArtifact id="big" title="Big">\n' +
      `<boltAction type="file" filePath="src/Big.tsx"><![CDATA[\n${fileBody}]]></boltAction>\n` +
      '</boltArtifact>';
    const parser = new IncrementalBoltArtifactParser({});

    const startTime = performance.now();
    for (let index = 0; index < fullText.length; index += 8) {
      await parser.pushChunk(fullText.slice(index, index + 8));
    }
    const elapsedMilliseconds = performance.now() - startTime;

    expect(parser.finish()).toEqual(parseBoltArtifactXml(fullText));
    // Rescanning the open action on every chunk took several seconds here;
    // a single pass takes well under a tenth of this bound.
    expect(elapsedMilliseconds).toBeLessThan(1500);
  }, 30_000);
});

describe('F2 (R12) prose that names <edits> before the real element', () => {
  test('reads base from the real <edits> element, not from a prose mention', () => {
    const parsed = parseEditsXml(
      'I will return an <edits> element.\n<edits base="rev_1"><edit path="a.ts" op="delete"/></edits>'
    );

    expect(parsed).toEqual({
      baseRevisionId: 'rev_1',
      summary: null,
      edits: [{ operation: 'delete', path: 'a.ts' }],
      isComplete: true,
      problems: [],
    });
  });
});

describe('F3 (R7, E6) prose that names <boltArtifact> before the real element', () => {
  const documentText =
    'I will write a <boltArtifact> for you.\n' +
    '<boltArtifact id="x" title="T">\n' +
    '<boltAction type="file" filePath="a.ts"><![CDATA[export const a = 1;]]></boltAction>\n' +
    '</boltArtifact>';

  test('one-shot parsing reads id and title from the real <boltArtifact> tag', () => {
    const parsed = parseBoltArtifactXml(documentText);

    expect(parsed.artifactId).toBe('x');
    expect(parsed.title).toBe('T');
    expect(parsed.files.map((file) => file.path)).toEqual(['a.ts']);
    expect(parsed.isComplete).toBe(true);
  });

  test('streaming announces the real metadata once, before the file, even one character at a time', async () => {
    const handlerCallLog: string[] = [];
    const parser = new IncrementalBoltArtifactParser({
      onArtifactMetadata: async (metadata) => {
        handlerCallLog.push(`metadata ${metadata.artifactId} ${metadata.title}`);
      },
      onFileCompleted: async (file) => {
        handlerCallLog.push(`file ${file.path}`);
      },
    });

    for (const character of documentText) {
      await parser.pushChunk(character);
    }

    expect(handlerCallLog).toEqual(['metadata x T', 'file a.ts']);
  });
});

describe('F4 (R12, R13) <edit> text inside the summary', () => {
  test('an <edit> written inside the summary CDATA is not parsed as an edit', () => {
    const parsed = parseEditsXml(
      '<edits base="r"><summary><![CDATA[see <edit path="x.ts" op="delete"/> note]]></summary>' +
        '<edit path="a.ts" op="delete"/></edits>'
    );

    expect(parsed).toEqual({
      baseRevisionId: 'r',
      summary: 'see <edit path="x.ts" op="delete"/> note',
      edits: [{ operation: 'delete', path: 'a.ts' }],
      isComplete: true,
      problems: [],
    });
  });

  test('a summary that only mentions <edit> adds no false "has no path" problem', () => {
    const parsed = parseEditsXml(
      '<edits base="r"><summary><![CDATA[Each <edit> changes one file.]]></summary>' +
        '<edit path="a.ts" op="delete"/></edits>'
    );

    expect(parsed.edits).toEqual([{ operation: 'delete', path: 'a.ts' }]);
    expect(parsed.problems).toEqual([]);
  });
});

describe('F5 (R13) create or rewrite without content', () => {
  test.each([
    ['self-closing create', '<edit path="a.ts" op="create"/>', 'create'],
    ['self-closing rewrite', '<edit path="a.ts" op="rewrite"/>', 'rewrite'],
    ['empty rewrite element', '<edit path="a.ts" op="rewrite"></edit>', 'rewrite'],
    [
      'whitespace-only create CDATA',
      '<edit path="a.ts" op="create"><![CDATA[\n  \n]]></edit>',
      'create',
    ],
  ])('a %s is skipped with a problem, and the next edit is kept', (_label, editXml, operation) => {
    const parsed = parseEditsXml(
      `<edits base="r">${editXml}<edit path="b.ts" op="delete"/></edits>`
    );

    expect(parsed.edits).toEqual([{ operation: 'delete', path: 'b.ts' }]);
    expect(parsed.problems).toEqual([
      `Edit for a.ts has op="${operation}" but no content, so it was skipped.`,
    ]);
    expect(parsed.isComplete).toBe(true);
  });

  test('a self-closing or empty delete is still accepted without a problem', () => {
    const parsed = parseEditsXml(
      '<edits base="r"><edit path="a.ts" op="delete"/><edit path="b.ts" op="delete"></edit></edits>'
    );

    expect(parsed.edits).toEqual([
      { operation: 'delete', path: 'a.ts' },
      { operation: 'delete', path: 'b.ts' },
    ]);
    expect(parsed.problems).toEqual([]);
  });
});
