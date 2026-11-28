import type { SnapshotXmlInput, ParsedRevisionSnapshot } from '../artifact-xml/artifact-xml-types';
import type { NewRevisionValues } from './revision-repository';
import type { RevisionManifest } from './revision-types';

export type RevisionSnapshotCodec = {
  serialize(input: SnapshotXmlInput): string;
  parse(xml: string): ParsedRevisionSnapshot;
};

/** Everything a commit writes, built in memory before anything is stored. */
export type PreparedRevision = {
  values: NewRevisionValues;
  gzippedSnapshot: Uint8Array;
  manifest: RevisionManifest;
  patchText: string | null;
  changedPaths: string[];
};
