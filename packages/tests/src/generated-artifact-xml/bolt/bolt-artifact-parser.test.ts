import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, test } from 'bun:test';

import { parseBoltArtifactXml } from '@repo/generated-artifact-xml/src/bolt/bolt-artifact-parser.ts';

function readFixture(fileName: string): string {
  return readFileSync(join(import.meta.dir, '__fixtures__', fileName), 'utf8');
}

describe('parseBoltArtifactXml', () => {
  // TP05 (R1, E1)
  test('TP05 code containing ]]> and nested generics is kept whole, and the next file still parses', () => {
    const parsed = parseBoltArtifactXml(readFixture('bolt-unescaped-cdata-end.xml'));

    expect(parsed.files).toEqual([
      {
        path: 'src/grid.ts',
        content:
          'type Grid = Array<Array<number>>;\n' +
          '\n' +
          'export function isCellAbove(matrix: number[], a: number[], i: number): boolean {\n' +
          '  const isAbove = matrix[a[i]]>0;\n' +
          '  return isAbove;\n' +
          '}\n',
        language: 'typescript',
      },
      {
        path: 'src/main.ts',
        content:
          "import { isCellAbove } from './grid';\n" +
          '\n' +
          'console.log(isCellAbove([1, 2], [0, 1], 1));\n',
        language: 'typescript',
      },
    ]);
    expect(parsed.isComplete).toBe(true);
    expect(parsed.incompleteFilePath).toBeNull();
  });

  // TP05 (R2, E2)
  test('TP05 a correctly escaped ]]> in the model output is joined back into the file', () => {
    const parsed = parseBoltArtifactXml(readFixture('bolt-escaped-split-cdata.xml'));

    expect(parsed.files).toEqual([
      {
        path: 'src/cdata-marker.ts',
        content: 'export const cdataEndMarker = "]]>";\n',
        language: 'typescript',
      },
    ]);
  });

  // TP06 (R3, E3)
  test('TP06 shell actions become trimmed shell commands and every other type is listed as ignored', () => {
    const parsed = parseBoltArtifactXml(readFixture('bolt-unknown-action-types.xml'));

    expect(parsed.files.map((file) => file.path)).toEqual(['src/App.tsx']);
    expect(parsed.shellCommands).toEqual(['npm install', 'npm run dev']);
    expect(parsed.ignoredActionTypes).toEqual([
      'npm',
      '(missing type)',
      'file (missing filePath)',
      'start',
    ]);
  });

  // TP07 (R4, R5, E4, E8)
  test('TP07 duplicate and ./-prefixed paths collapse to the last content at the last position', () => {
    const parsed = parseBoltArtifactXml(readFixture('bolt-duplicate-paths.xml'));

    expect(parsed.files).toEqual([
      { path: 'src/index.css', content: 'body { margin: 0; }\n', language: 'css' },
      { path: 'src/styles/theme.css', content: ':root { --primary: #0af; }\n', language: 'css' },
      {
        path: 'src/App.tsx',
        // Only one leading newline is dropped; trailing blank lines and spaces are trimmed.
        content: '\nexport default function App() {\n  return <main>v2</main>;\n}\n',
        language: 'typescript',
      },
      { path: 'src/empty.ts', content: '\n', language: 'typescript' },
    ]);
  });

  // TP08 (R6, E5)
  test('TP08 a stream cut inside a file returns the finished files and names the cut one', () => {
    const parsed = parseBoltArtifactXml(readFixture('bolt-truncated-mid-file.xml'));

    expect(parsed.files.map((file) => file.path)).toEqual(['src/App.tsx']);
    expect(parsed.isComplete).toBe(false);
    expect(parsed.incompleteFilePath).toBe('src/components/Header.tsx');
  });

  // TP09 (R7, E6)
  test('TP09 prose and a markdown fence before the artifact are ignored and the title is decoded', () => {
    const parsed = parseBoltArtifactXml(readFixture('bolt-prose-before-xml.xml'));

    expect(parsed.artifactId).toBe('landing-page');
    expect(parsed.title).toBe(`Tom & Jerry's "Cafe" <Home>`);
    expect(parsed.isComplete).toBe(true);
    expect(parsed.files).toEqual([
      {
        path: 'src/App.tsx',
        content:
          'export default function App() {\n' +
          '  return <section className="hero">Tom &amp; Jerry</section>;\n' +
          '}\n',
        language: 'typescript',
      },
    ]);
  });

  // TP09 (R7)
  test('TP09 a clean document reads metadata, files and shell commands and is complete', () => {
    const parsed = parseBoltArtifactXml(readFixture('bolt-clean.xml'));

    expect(parsed).toEqual({
      artifactId: 'todo-app',
      title: 'Todo App',
      files: [
        {
          path: 'package.json',
          content: '{\n  "name": "todo-app",\n  "private": true\n}\n',
          language: 'json',
        },
        {
          path: 'src/App.tsx',
          content: 'export default function App() {\n  return <h1>Todos</h1>;\n}\n',
          language: 'typescript',
        },
      ],
      shellCommands: ['npm install'],
      ignoredActionTypes: [],
      isComplete: true,
      incompleteFilePath: null,
    });
  });

  // TP09 (R7)
  test('TP09 a document without </boltArtifact> is not complete even when every action closed', () => {
    const fullText = readFixture('bolt-clean.xml');
    const withoutArtifactEnd = fullText.slice(0, fullText.indexOf('</boltArtifact>'));

    const parsed = parseBoltArtifactXml(withoutArtifactEnd);

    expect(parsed.files.map((file) => file.path)).toEqual(['package.json', 'src/App.tsx']);
    expect(parsed.isComplete).toBe(false);
    expect(parsed.incompleteFilePath).toBeNull();
  });

  // TP22 (R3, R5) — edge case: an empty action must not take the next action's content.
  test('TP22 a self-closing file action does not swallow the next file action', () => {
    const parsed = parseBoltArtifactXml(
      '<boltArtifact id="a" title="A">\n' +
        '<boltAction type="file" filePath="a.ts"/>\n' +
        '<boltAction type="file" filePath="b.ts"><![CDATA[B]]></boltAction>\n' +
        '</boltArtifact>'
    );

    const fileB = parsed.files.find((file) => file.path === 'b.ts');
    const fileA = parsed.files.find((file) => file.path === 'a.ts');
    expect(fileB?.content).toBe('B\n');
    expect(fileA?.content).not.toBe('B\n');
    expect(parsed.isComplete).toBe(true);
  });

  // TP25 (R7) — edge case: a > inside an attribute value does not end the tag.
  test('TP25 a > inside a quoted attribute value is part of the value', () => {
    const parsed = parseBoltArtifactXml(
      '<boltArtifact id="a1" title="React > 18 demo">\n' +
        '<boltAction type="file" filePath="src/a.ts"><![CDATA[export const a = 1;]]></boltAction>\n' +
        '</boltArtifact>'
    );

    expect(parsed.title).toBe('React > 18 demo');
    expect(parsed.files.map((file) => file.path)).toEqual(['src/a.ts']);
  });

  // TP26 (R6) — edge case: truncation outside a file's CDATA.
  test('TP26 a stream cut inside an opening tag keeps the finished files and is not complete', () => {
    const fullText = readFixture('bolt-clean.xml');
    const cutText = fullText.slice(
      0,
      fullText.indexOf('filePath="src/App') + 'filePath="src/A'.length
    );

    const parsed = parseBoltArtifactXml(cutText);

    expect(parsed.files.map((file) => file.path)).toEqual(['package.json']);
    expect(parsed.isComplete).toBe(false);
  });

  // TP26 (R6) — edge case: truncation inside a shell action.
  test('TP26 a stream cut inside a shell action drops that command and is not complete', () => {
    const fullText = readFixture('bolt-clean.xml');
    const cutText = fullText.slice(0, fullText.indexOf('npm install') + 'npm ins'.length);

    const parsed = parseBoltArtifactXml(cutText);

    expect(parsed.files.map((file) => file.path)).toEqual(['package.json', 'src/App.tsx']);
    expect(parsed.shellCommands).toEqual([]);
    expect(parsed.isComplete).toBe(false);
    expect(parsed.incompleteFilePath).toBeNull();
  });
});
