import { describe, expect, test } from 'bun:test';

import * as artifactXmlPackage from '@repo/generated-artifact-xml/src/index.ts';
import { NotImplementedYetError } from '@repo/shared-types';

const EXPORTED_FUNCTION_AND_CLASS_NAMES = [
  'parseBoltArtifactXml',
  'IncrementalBoltArtifactParser',
  'escapeTextForCdata',
  'serializeFilesAsBoltArtifactXml',
  'parseRevisionSnapshotXml',
  'serializeRevisionSnapshotXml',
  'parseEditsXml',
  'serializeTurnTranscriptXml',
  'getLanguageFromFilePath',
] as const;

describe('@repo/generated-artifact-xml package entry', () => {
  // TP20 (R9)
  test.each(EXPORTED_FUNCTION_AND_CLASS_NAMES)(
    'TP20 %s is exported as a function or class',
    (exportName) => {
      expect(typeof artifactXmlPackage[exportName]).toBe('function');
    }
  );

  // TP20 (R9) — no export is still the spec 00 stub.
  test('TP20 no exported function throws NotImplementedYetError for a minimal valid input', async () => {
    const minimalBoltXml = '<boltArtifact id="a" title="A"></boltArtifact>';
    const callEveryExport: (() => unknown)[] = [
      () => artifactXmlPackage.parseBoltArtifactXml(minimalBoltXml),
      async () => {
        const parser = new artifactXmlPackage.IncrementalBoltArtifactParser({});
        await parser.pushChunk(minimalBoltXml);
        return parser.finish();
      },
      () => artifactXmlPackage.escapeTextForCdata('text'),
      () =>
        artifactXmlPackage.serializeFilesAsBoltArtifactXml({
          artifactId: 'a',
          title: 'A',
          files: [],
        }),
      () =>
        artifactXmlPackage.parseRevisionSnapshotXml(
          artifactXmlPackage.serializeRevisionSnapshotXml({
            projectId: 'p',
            revisionId: 'r',
            parentRevisionId: null,
            techStack: 'vite-react',
            title: 'T',
            createdAt: '2026-11-28T00:00:00.000Z',
            files: [],
          })
        ),
      () => artifactXmlPackage.parseEditsXml('<edits base="r"></edits>'),
      () =>
        artifactXmlPackage.serializeTurnTranscriptXml({
          turnId: 't',
          threadId: 'th',
          kind: 'edit',
          baseRevisionId: null,
          resultRevisionId: null,
          userMessage: 'hi',
          contextFilePaths: [],
          model: null,
          promptVersion: null,
          rawModelOutput: '',
          summary: null,
          editOutcomes: [],
        }),
      () => artifactXmlPackage.getLanguageFromFilePath('a.ts'),
    ];

    const stubbedFunctionNames: string[] = [];
    for (const callExport of callEveryExport) {
      try {
        await callExport();
      } catch (error) {
        if (error instanceof NotImplementedYetError) {
          stubbedFunctionNames.push(error.functionName);
        } else {
          throw error;
        }
      }
    }

    expect(stubbedFunctionNames).toEqual([]);
  });
});
