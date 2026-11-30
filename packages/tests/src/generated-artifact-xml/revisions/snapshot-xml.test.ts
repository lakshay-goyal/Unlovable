import { describe, expect, test } from 'bun:test';

import {
  parseRevisionSnapshotXml,
  serializeRevisionSnapshotXml,
  SNAPSHOT_SCHEMA_NAME,
  SnapshotXmlFormatError,
} from '@repo/generated-artifact-xml/src/revisions/snapshot-xml.ts';
import { readXmlAttributes } from '@repo/generated-artifact-xml/src/shared/xml-scanner.ts';

import type { SnapshotXmlInput } from '@repo/shared-types/generated-artifact-xml/artifact-xml-types';

function buildSnapshotInput(overrides: Partial<SnapshotXmlInput> = {}): SnapshotXmlInput {
  return {
    projectId: 'project_1',
    revisionId: 'revision_2',
    parentRevisionId: 'revision_1',
    techStack: 'vite-react',
    title: 'Tom & Jerry ]]> Cafe',
    createdAt: '2026-11-28T10:00:00.000Z',
    files: [
      { path: 'src/z-last.ts', content: 'export const last = true;\n', sha256: 'sha-z' },
      {
        path: 'README.md',
        content: '# Café 👋\n\nUnicode stays exact.\n',
        sha256: 'sha-readme',
      },
      {
        path: 'src/a-first.ts',
        content: 'const isAbove = matrix[a[i]]>0;\nconst marker = "]]>";\n',
        sha256: 'sha-a',
      },
    ],
    ...overrides,
  };
}

// Reads the attributes of every <file ...> opening tag in document order.
function readFileElementAttributes(xml: string): Record<string, string>[] {
  const attributeList: Record<string, string>[] = [];
  let searchFromIndex = 0;
  while (true) {
    const fileTagStartIndex = xml.indexOf('<file ', searchFromIndex);
    if (fileTagStartIndex === -1) {
      return attributeList;
    }
    const fileTagEndIndex = xml.indexOf('>', fileTagStartIndex);
    attributeList.push(
      readXmlAttributes(xml.slice(fileTagStartIndex + '<file'.length, fileTagEndIndex))
    );
    searchFromIndex = fileTagEndIndex;
  }
}

function captureThrownError(action: () => unknown): unknown {
  try {
    action();
  } catch (error) {
    return error;
  }
  return null;
}

describe('serializeRevisionSnapshotXml and parseRevisionSnapshotXml', () => {
  // TP13 (R10)
  test('TP13 a snapshot round-trips to the same project, revision, parent, stack, title and sorted files', () => {
    const input = buildSnapshotInput();

    const parsed = parseRevisionSnapshotXml(serializeRevisionSnapshotXml(input));

    expect(parsed).toEqual({
      projectId: 'project_1',
      revisionId: 'revision_2',
      parentRevisionId: 'revision_1',
      techStack: 'vite-react',
      title: 'Tom & Jerry ]]> Cafe',
      files: [
        { path: 'README.md', content: '# Café 👋\n\nUnicode stays exact.\n' },
        {
          path: 'src/a-first.ts',
          content: 'const isAbove = matrix[a[i]]>0;\nconst marker = "]]>";\n',
        },
        { path: 'src/z-last.ts', content: 'export const last = true;\n' },
      ],
    });
  });

  // TP13 (R10)
  test('TP13 files are written sorted by path with language, sha256 and utf-8 byte counts', () => {
    const xml = serializeRevisionSnapshotXml(buildSnapshotInput());

    expect(readFileElementAttributes(xml)).toEqual([
      {
        path: 'README.md',
        lang: 'markdown',
        sha256: 'sha-readme',
        bytes: String(Buffer.byteLength('# Café 👋\n\nUnicode stays exact.\n', 'utf8')),
      },
      {
        path: 'src/a-first.ts',
        lang: 'typescript',
        sha256: 'sha-a',
        bytes: String(
          Buffer.byteLength('const isAbove = matrix[a[i]]>0;\nconst marker = "]]>";\n', 'utf8')
        ),
      },
      {
        path: 'src/z-last.ts',
        lang: 'typescript',
        sha256: 'sha-z',
        bytes: String(Buffer.byteLength('export const last = true;\n', 'utf8')),
      },
    ]);
  });

  // TP13 (R10)
  test('TP13 the project element carries the schema name and the files element the count', () => {
    const xml = serializeRevisionSnapshotXml(buildSnapshotInput());
    const projectTagStartIndex = xml.indexOf('<project ');
    const projectAttributes = readXmlAttributes(
      xml.slice(projectTagStartIndex + '<project'.length, xml.indexOf('>', projectTagStartIndex))
    );

    expect(SNAPSHOT_SCHEMA_NAME).toBe('unlovable/snapshot@2');
    expect(projectAttributes).toEqual({
      id: 'project_1',
      revision: 'revision_2',
      parent: 'revision_1',
      stack: 'vite-react',
      schema: 'unlovable/snapshot@2',
      createdAt: '2026-11-28T10:00:00.000Z',
    });
    expect(xml).toContain('<files count="3">');
  });

  // TP24 (R10) — edge case: null parent and content the Bolt rules would normalize.
  test('TP24 a null parent and content without a trailing newline round-trip byte for byte', () => {
    const input = buildSnapshotInput({
      parentRevisionId: null,
      files: [
        { path: 'src/raw.ts', content: '\nexport {}', sha256: 'sha-raw' },
        { path: 'src/spaces.ts', content: 'const a = 1;   \n\n\n', sha256: 'sha-spaces' },
      ],
    });

    const parsed = parseRevisionSnapshotXml(serializeRevisionSnapshotXml(input));

    expect(parsed.parentRevisionId).toBeNull();
    expect(parsed.files).toEqual([
      { path: 'src/raw.ts', content: '\nexport {}' },
      { path: 'src/spaces.ts', content: 'const a = 1;   \n\n\n' },
    ]);
  });

  // TP24 (R10)
  test('TP24 a snapshot with no files round-trips', () => {
    const parsed = parseRevisionSnapshotXml(
      serializeRevisionSnapshotXml(buildSnapshotInput({ files: [] }))
    );

    expect(parsed.files).toEqual([]);
  });
});

describe('parseRevisionSnapshotXml rejects broken documents', () => {
  // TP14 (R11, E9)
  test('TP14 a different schema throws SnapshotXmlFormatError naming the schema', () => {
    const xml = serializeRevisionSnapshotXml(buildSnapshotInput()).replace(
      'schema="unlovable/snapshot@2"',
      'schema="unlovable/snapshot@1"'
    );

    const error = captureThrownError(() => parseRevisionSnapshotXml(xml));

    expect(error).toBeInstanceOf(SnapshotXmlFormatError);
    expect((error as Error).message).toContain('unlovable/snapshot@1');
  });

  // TP14 (R11)
  test('TP14 a document without a <project> element throws SnapshotXmlFormatError', () => {
    const error = captureThrownError(() =>
      parseRevisionSnapshotXml('<?xml version="1.0" encoding="UTF-8"?>\n<files count="0"></files>')
    );

    expect(error).toBeInstanceOf(SnapshotXmlFormatError);
    expect((error as Error).message.toLowerCase()).toContain('project');
  });

  // TP14 (R11)
  test('TP14 a file whose content never closes throws SnapshotXmlFormatError', () => {
    const fullXml = serializeRevisionSnapshotXml(buildSnapshotInput());
    const cutXml = fullXml.slice(0, fullXml.indexOf('export const last'));

    const error = captureThrownError(() => parseRevisionSnapshotXml(cutXml));

    expect(error).toBeInstanceOf(SnapshotXmlFormatError);
    expect((error as Error).message).toMatch(/clos/i);
  });

  // TP14 (R11, E9)
  test('TP14 a count that does not match the files throws with the exact counts', () => {
    const xml = serializeRevisionSnapshotXml(
      buildSnapshotInput({
        files: [
          { path: 'a.ts', content: 'a\n', sha256: 'sha-a' },
          { path: 'b.ts', content: 'b\n', sha256: 'sha-b' },
        ],
      })
    ).replace('<files count="2">', '<files count="3">');

    const error = captureThrownError(() => parseRevisionSnapshotXml(xml));

    expect(error).toBeInstanceOf(SnapshotXmlFormatError);
    expect((error as Error).message).toBe('The snapshot says it has 3 files but contains 2.');
  });
});
