import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, test } from 'bun:test';

import { parseBoltArtifactXml } from '@repo/generated-artifact-xml/src/bolt/bolt-artifact-parser.ts';
import { IncrementalBoltArtifactParser } from '@repo/generated-artifact-xml/src/bolt/incremental-bolt-parser.ts';

import type { ParsedBoltArtifact } from '@repo/shared-types/generated-artifact-xml/artifact-xml-types';

const BOLT_FIXTURE_NAMES = [
  'bolt-clean.xml',
  'bolt-unescaped-cdata-end.xml',
  'bolt-escaped-split-cdata.xml',
  'bolt-truncated-mid-file.xml',
  'bolt-duplicate-paths.xml',
  'bolt-unknown-action-types.xml',
  'bolt-prose-before-xml.xml',
];

function readFixture(fileName: string): string {
  return readFileSync(join(import.meta.dir, '__fixtures__', fileName), 'utf8');
}

// Small seeded random number generator (mulberry32) so every run uses the same chunk sizes.
function createSeededRandomNumberGenerator(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function splitIntoRandomChunks(text: string, seed: number, maximumChunkLength: number): string[] {
  const nextRandomNumber = createSeededRandomNumberGenerator(seed);
  const chunks: string[] = [];
  let chunkStartIndex = 0;
  while (chunkStartIndex < text.length) {
    const chunkLength = 1 + Math.floor(nextRandomNumber() * maximumChunkLength);
    chunks.push(text.slice(chunkStartIndex, chunkStartIndex + chunkLength));
    chunkStartIndex += chunkLength;
  }
  return chunks;
}

async function parseInChunks(chunks: string[]): Promise<ParsedBoltArtifact> {
  const parser = new IncrementalBoltArtifactParser({
    onArtifactMetadata: async () => {},
    onFileCompleted: async () => {},
  });
  for (const chunk of chunks) {
    await parser.pushChunk(chunk);
  }
  return parser.finish();
}

describe('IncrementalBoltArtifactParser', () => {
  // TP10 (R8, E7)
  test.each(BOLT_FIXTURE_NAMES)(
    'TP10 %s pushed in random chunk sizes gives the same result as one-shot parsing',
    async (fixtureName) => {
      const fullText = readFixture(fixtureName);
      const oneShotResult = parseBoltArtifactXml(fullText);

      for (const seed of [1, 7, 42, 1234, 99991]) {
        for (const maximumChunkLength of [3, 17, 64]) {
          const chunks = splitIntoRandomChunks(fullText, seed, maximumChunkLength);
          expect(await parseInChunks(chunks)).toEqual(oneShotResult);
        }
      }
    }
  );

  // TP10 (R8, E7)
  test.each(BOLT_FIXTURE_NAMES)(
    'TP10 %s pushed one character at a time gives the same result as one-shot parsing',
    async (fixtureName) => {
      const fullText = readFixture(fixtureName);

      expect(await parseInChunks(fullText.split(''))).toEqual(parseBoltArtifactXml(fullText));
    }
  );

  // TP11 (R8)
  test('TP11 metadata is announced once and each closed file once, in order, as chunks arrive', async () => {
    const fullText = readFixture('bolt-clean.xml');
    const handlerCallLog: string[] = [];
    const parser = new IncrementalBoltArtifactParser({
      onArtifactMetadata: async (metadata) => {
        handlerCallLog.push(`metadata ${metadata.artifactId} ${metadata.title}`);
      },
      onFileCompleted: async (file) => {
        handlerCallLog.push(`file ${file.path} ${JSON.stringify(file.content)}`);
      },
    });

    // Push everything up to the end of the first file action.
    const firstActionEndIndex = fullText.indexOf('</boltAction>') + '</boltAction>'.length;
    for (const chunk of splitIntoRandomChunks(fullText.slice(0, firstActionEndIndex), 5, 4)) {
      await parser.pushChunk(chunk);
    }
    expect(handlerCallLog).toEqual([
      'metadata todo-app Todo App',
      `file package.json ${JSON.stringify('{\n  "name": "todo-app",\n  "private": true\n}\n')}`,
    ]);

    // Push the rest one character at a time.
    for (const character of fullText.slice(firstActionEndIndex)) {
      await parser.pushChunk(character);
    }
    expect(handlerCallLog).toEqual([
      'metadata todo-app Todo App',
      `file package.json ${JSON.stringify('{\n  "name": "todo-app",\n  "private": true\n}\n')}`,
      `file src/App.tsx ${JSON.stringify('export default function App() {\n  return <h1>Todos</h1>;\n}\n')}`,
    ]);
    expect(parser.finish().isComplete).toBe(true);
  });

  // TP11 (R8)
  test('TP11 a file still open when the chunks stop is not announced', async () => {
    const announcedFilePaths: string[] = [];
    const parser = new IncrementalBoltArtifactParser({
      onFileCompleted: async (file) => {
        announcedFilePaths.push(file.path);
      },
    });

    await parser.pushChunk(readFixture('bolt-truncated-mid-file.xml'));

    expect(announcedFilePaths).toEqual(['src/App.tsx']);
    expect(parser.finish().incompleteFilePath).toBe('src/components/Header.tsx');
  });

  // TP23 (R4, R8) — edge case: duplicate paths seen through the handler.
  test('TP23 a path written twice is announced twice with the normalized path, and finish keeps the last', async () => {
    const announcedFiles: { path: string; content: string }[] = [];
    const parser = new IncrementalBoltArtifactParser({
      onFileCompleted: async (file) => {
        announcedFiles.push({ path: file.path, content: file.content });
      },
    });

    for (const chunk of splitIntoRandomChunks(readFixture('bolt-duplicate-paths.xml'), 3, 11)) {
      await parser.pushChunk(chunk);
    }

    const appFileAnnouncements = announcedFiles.filter((file) => file.path === 'src/App.tsx');
    expect(appFileAnnouncements.map((file) => file.content)).toEqual([
      'export default function App() {\n  return <main>v1</main>;\n}\n',
      '\nexport default function App() {\n  return <main>v2</main>;\n}\n',
    ]);
    expect(parser.finish().files.map((file) => file.path)).toEqual([
      'src/index.css',
      'src/styles/theme.css',
      'src/App.tsx',
      'src/empty.ts',
    ]);
  });
});
