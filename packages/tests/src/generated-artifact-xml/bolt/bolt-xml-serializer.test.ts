import { describe, expect, test } from 'bun:test';

import { parseBoltArtifactXml } from '@repo/generated-artifact-xml/src/bolt/bolt-artifact-parser.ts';
import { serializeFilesAsBoltArtifactXml } from '@repo/generated-artifact-xml/src/bolt/bolt-xml-serializer.ts';
import { escapeTextForCdata } from '@repo/generated-artifact-xml/src/shared/cdata.ts';

describe('escapeTextForCdata', () => {
  // TP04 (R9)
  test('TP04 replaces every ]]> with the split CDATA form', () => {
    expect(escapeTextForCdata('a]]>b]]>c')).toBe('a]]]]><![CDATA[>b]]]]><![CDATA[>c');
  });

  // TP04 (R9)
  test('TP04 leaves text without ]]> unchanged', () => {
    expect(escapeTextForCdata('const list = [[1]];\nconst x = a > b;')).toBe(
      'const list = [[1]];\nconst x = a > b;'
    );
  });
});

describe('serializeFilesAsBoltArtifactXml', () => {
  // TP12 (R9)
  test('TP12 files with ]]>, quotes and ampersands survive a serialize then parse round trip', () => {
    const files = [
      {
        path: 'src/Tom & "Jerry".ts',
        content: 'const isAbove = matrix[a[i]]>0;\nconst marker = "]]>";\n',
      },
      { path: 'README.md', content: '# Tom & Jerry <Cafe>\n' },
    ];

    const xml = serializeFilesAsBoltArtifactXml({
      artifactId: 'artifact-1',
      title: `Tom & "Jerry's" <Cafe>`,
      files,
    });
    const parsed = parseBoltArtifactXml(xml);

    expect(parsed).toEqual({
      artifactId: 'artifact-1',
      title: `Tom & "Jerry's" <Cafe>`,
      files: [
        { path: 'src/Tom & "Jerry".ts', content: files[0]!.content, language: 'typescript' },
        { path: 'README.md', content: files[1]!.content, language: 'markdown' },
      ],
      shellCommands: [],
      ignoredActionTypes: [],
      isComplete: true,
      incompleteFilePath: null,
    });
  });

  // TP12 (R9)
  test('TP12 writes one file action per file with the CDATA end escaped', () => {
    const xml = serializeFilesAsBoltArtifactXml({
      artifactId: 'artifact-2',
      title: 'Two files',
      files: [
        { path: 'a.ts', content: 'const a = "]]>";\n' },
        { path: 'b.ts', content: 'const b = 2;\n' },
      ],
    });

    expect(xml.split('<boltAction type="file"').length - 1).toBe(2);
    expect(xml).toContain('const a = "]]]]><![CDATA[>";');
    expect(xml.trim().endsWith('</boltArtifact>')).toBe(true);
  });
});
