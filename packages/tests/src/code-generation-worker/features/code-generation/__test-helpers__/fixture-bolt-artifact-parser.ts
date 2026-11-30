/**
 * Tiny Bolt parser used only by spec 06 tests, because the real parser (spec 02) is still a stub
 * in this worktree. It understands exactly the shapes in `../__fixtures__/*-create-reply.xml`.
 */
/**
 * Tiny Bolt parser used only by spec 06 tests, because the real parser (spec 02) is still a stub
 * in this worktree. It understands exactly the shapes in `../__fixtures__/*-create-reply.xml`.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import type {
  IncrementalBoltParserHandlers,
  ParsedBoltArtifact,
  ParsedBoltFile,
} from '@repo/shared-types/generated-artifact-xml/artifact-xml-types';

const artifactOpeningTagPattern = /<boltArtifact\s+id="([^"]*)"\s+title="([^"]*)"\s*>/;
const fileActionPattern =
  /<boltAction\s+type="file"\s+filePath="([^"]+)"\s*><!\[CDATA\[([\s\S]*?)\]\]><\/boltAction>/g;
const shellActionPattern =
  /<boltAction\s+type="shell"\s*><!\[CDATA\[([\s\S]*?)\]\]><\/boltAction>/g;

export type CreateReplyFixtureName =
  | 'landing-page-create-reply'
  | 'unsafe-path-create-reply'
  | 'empty-create-reply';

export async function readCreateReplyFixture(name: CreateReplyFixtureName): Promise<string> {
  return readFile(path.join(import.meta.dir, '..', '__fixtures__', `${name}.xml`), 'utf8');
}

export function parseFixtureBoltArtifact(xml: string): ParsedBoltArtifact {
  const opening = artifactOpeningTagPattern.exec(xml);
  const files: ParsedBoltFile[] = [...xml.matchAll(fileActionPattern)].map((match) => ({
    path: match[1] ?? '',
    content: match[2] ?? '',
    language: 'plaintext',
  }));
  const shellCommands = [...xml.matchAll(shellActionPattern)].map((match) => match[1] ?? '');

  return {
    artifactId: opening?.[1] ?? null,
    title: opening?.[2] ?? null,
    files,
    shellCommands,
    ignoredActionTypes: [],
    isComplete: xml.includes('</boltArtifact>'),
    incompleteFilePath: null,
  };
}

/** Incremental parser fake: reports the artifact metadata once, as soon as the opening tag is complete. */
export function createFixtureIncrementalParser(handlers: IncrementalBoltParserHandlers): {
  pushChunk(text: string): Promise<void>;
} {
  let receivedText = '';
  let metadataReported = false;

  return {
    async pushChunk(text: string): Promise<void> {
      receivedText += text;
      if (metadataReported) return;
      const opening = artifactOpeningTagPattern.exec(receivedText);
      if (!opening) return;
      metadataReported = true;
      await handlers.onArtifactMetadata?.({
        artifactId: opening[1] ?? null,
        title: opening[2] ?? null,
      });
    },
  };
}
