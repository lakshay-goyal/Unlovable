import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, test } from 'bun:test';

import { parseEditsXml } from '@repo/generated-artifact-xml/src/edits/edits-xml-parser.ts';

import type { ParsedEditsResponse } from '@repo/shared-types/generated-artifact-xml/artifact-xml-types';

function readFixture(fileName: string): string {
  return readFileSync(join(import.meta.dir, '__fixtures__', fileName), 'utf8');
}

const EXPECTED_CLEAN_EDITS_RESULT: ParsedEditsResponse = {
  baseRevisionId: 'rev_01',
  summary: 'Darkened the hero and added testimonials.',
  edits: [
    {
      operation: 'patch',
      path: 'components/hero.tsx',
      // Block text is the lines between the markers joined with \n (spec 02 Q3).
      blocks: [
        {
          search: '    <section className="bg-white">',
          replace: '    <section className="bg-primary">',
        },
        {
          search: '      <h1 className="text-black">Welcome</h1>',
          replace: '      <h1 className="text-white">Welcome</h1>',
        },
      ],
    },
    {
      operation: 'create',
      path: 'components/testimonials.tsx',
      content: 'export function Testimonials() {\n  return <section>Loved by teams</section>;\n}\n',
    },
    {
      operation: 'rewrite',
      path: 'app/page.tsx',
      content:
        "import { Hero } from '../components/hero';\n" +
        "import { Testimonials } from '../components/testimonials';\n" +
        '\n' +
        'export default function Page() {\n' +
        '  return (\n' +
        '    <>\n' +
        '      <Hero />\n' +
        '      <Testimonials />\n' +
        '    </>\n' +
        '  );\n' +
        '}\n',
    },
    { operation: 'delete', path: 'old.tsx' },
  ],
  isComplete: true,
  problems: [],
};

describe('parseEditsXml', () => {
  // TP15 (R12)
  test('TP15 a clean reply gives patch, create, rewrite and delete edits with base and summary', () => {
    expect(parseEditsXml(readFixture('edits-clean.xml'))).toEqual(EXPECTED_CLEAN_EDITS_RESULT);
  });

  // TP15 (R12, E10)
  test('TP15 markers with trailing spaces are accepted and tab indentation is kept exactly', () => {
    expect(parseEditsXml(readFixture('edits-with-indentation.xml'))).toEqual({
      baseRevisionId: 'rev_02',
      summary: 'Moved the counter limit into a constant.',
      edits: [
        {
          operation: 'patch',
          path: 'src/counter.ts',
          blocks: [
            {
              search: '\tif (count > 10) {\n\t\tresetCounter();\n\t}',
              replace: '\tif (count > maximumCount) {\n\t\tresetCounter();\n\t}',
            },
          ],
        },
        { operation: 'delete', path: 'src/legacy-counter.ts' },
      ],
      isComplete: true,
      problems: [],
    });
  });

  // TP15 (R12)
  test('TP15 Windows line endings parse the same as the clean reply', () => {
    const replyWithWindowsLineEndings = readFixture('edits-clean.xml').replaceAll('\n', '\r\n');

    expect(parseEditsXml(replyWithWindowsLineEndings)).toEqual(EXPECTED_CLEAN_EDITS_RESULT);
  });

  // TP15 (R12) — spec 02 Q2 default: two edits for one path are kept in order.
  test('TP15 two patch edits for the same path are both kept in reply order', () => {
    const parsed = parseEditsXml(
      '<edits base="rev_09">\n' +
        '<edit path="a.ts" op="patch"><![CDATA[\n<<<<<<< SEARCH\none\n=======\ntwo\n>>>>>>> REPLACE\n]]></edit>\n' +
        '<edit path="a.ts" op="patch"><![CDATA[\n<<<<<<< SEARCH\ntwo\n=======\nthree\n>>>>>>> REPLACE\n]]></edit>\n' +
        '</edits>'
    );

    expect(parsed.edits).toEqual([
      { operation: 'patch', path: 'a.ts', blocks: [{ search: 'one', replace: 'two' }] },
      { operation: 'patch', path: 'a.ts', blocks: [{ search: 'two', replace: 'three' }] },
    ]);
    expect(parsed.summary).toBeNull();
  });

  // TP16 (R12)
  test('TP16 a reply wrapped in a markdown fence with prose around it parses like the clean one', () => {
    expect(parseEditsXml(readFixture('edits-in-markdown-fence.xml'))).toEqual(
      EXPECTED_CLEAN_EDITS_RESULT
    );
  });

  // TP17 (R13, E11)
  test('TP17 malformed edits are skipped one by one with one problem each, good edits are kept', () => {
    const parsed = parseEditsXml(readFixture('edits-malformed-blocks.xml'));

    expect(parsed.edits).toEqual([
      {
        operation: 'patch',
        path: 'src/a.tsx',
        blocks: [{ search: "const title = 'Old';", replace: "const title = 'New';" }],
      },
      { operation: 'create', path: 'src/g.tsx', content: 'export const ok = true;\n' },
    ]);
    expect(parsed.isComplete).toBe(true);
    expect(parsed.problems).toHaveLength(6);
    expect(parsed.problems).toContain('Edit for src/b.tsx has an unknown op "move".');
    expect(parsed.problems).toContain(
      'A SEARCH block for src/d.tsx is empty; use op="create" for new files.'
    );
    expect(parsed.problems).toContain('A SEARCH/REPLACE block for src/f.tsx is not closed.');
    for (const brokenPath of ['src/c.tsx', 'src/e.tsx']) {
      expect(parsed.problems.filter((problem) => problem.includes(brokenPath))).toHaveLength(1);
    }
    // The edit without a path is the one problem that names none of the paths in the reply.
    const problemsNamingNoPath = parsed.problems.filter(
      (problem) => !/src\/[a-g]\.tsx/.test(problem)
    );
    expect(problemsNamingNoPath).toHaveLength(1);
  });

  // TP18 (R14, E12)
  test('TP18 a reply cut inside the third edit returns the first two and names the cut edit', () => {
    expect(parseEditsXml(readFixture('edits-truncated.xml'))).toEqual({
      baseRevisionId: 'rev_04',
      summary: 'Added a footer.',
      edits: [
        {
          operation: 'patch',
          path: 'components/hero.tsx',
          blocks: [{ search: '    <h1>Welcome</h1>', replace: '    <h1>Welcome back</h1>' }],
        },
        {
          operation: 'rewrite',
          path: 'components/nav.tsx',
          content: 'export function Nav() {\n  return <nav>Home</nav>;\n}\n',
        },
      ],
      isComplete: false,
      problems: ['The reply stopped in the middle of the edit for components/footer.tsx.'],
    });
  });

  // TP18 (R14)
  test('TP18 a reply without an <edits> element returns nothing and says so', () => {
    expect(parseEditsXml('Sorry, I cannot help with that.')).toEqual({
      baseRevisionId: null,
      summary: null,
      edits: [],
      isComplete: false,
      problems: ['The reply did not contain an <edits> element.'],
    });
  });

  // TP21 (R12) — edge case: a self-closing delete must not swallow the next edit.
  test('TP21 a self-closing delete followed by a create gives both edits', () => {
    const parsed = parseEditsXml(
      '<edits base="rev_05">\n' +
        '  <edit path="old.tsx" op="delete"/>\n' +
        '  <edit path="b.tsx" op="create"><![CDATA[export const b = 1;]]></edit>\n' +
        '</edits>'
    );

    expect(parsed).toEqual({
      baseRevisionId: 'rev_05',
      summary: null,
      edits: [
        { operation: 'delete', path: 'old.tsx' },
        { operation: 'create', path: 'b.tsx', content: 'export const b = 1;\n' },
      ],
      isComplete: true,
      problems: [],
    });
  });
});
