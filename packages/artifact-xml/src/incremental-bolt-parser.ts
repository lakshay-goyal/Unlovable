// Stub: built by spec 02 of feature 001-architecture-revamp.
import { NotImplementedYetError } from '@repo/types';

import type { IncrementalBoltParserHandlers, ParsedBoltArtifact } from './artifact-xml-types';

export class IncrementalBoltArtifactParser {
  constructor(private readonly handlers: IncrementalBoltParserHandlers) {}

  async pushChunk(_text: string): Promise<void> {
    throw new NotImplementedYetError('IncrementalBoltArtifactParser.pushChunk', 'spec 02');
  }

  finish(): ParsedBoltArtifact {
    throw new NotImplementedYetError('IncrementalBoltArtifactParser.finish', 'spec 02');
  }
}
