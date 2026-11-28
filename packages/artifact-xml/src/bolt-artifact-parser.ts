// One-shot Bolt XML parsing for a finished (or cut-off) model reply.
//
// It is the incremental parser fed the whole text at once, so the streaming
// and the one-shot results can never disagree. Called by the code generation
// worker and by tests.

import type { ParsedBoltArtifact } from './artifact-xml-types';
import { IncrementalBoltArtifactParser } from './incremental-bolt-parser';

/** Parses a whole Bolt XML document; prose around it is ignored. */
export function parseBoltArtifactXml(xml: string): ParsedBoltArtifact {
  const parser = new IncrementalBoltArtifactParser({});
  parser.pushTextWithoutCallingHandlers(xml);
  return parser.finish();
}
