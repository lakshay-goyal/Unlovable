import type { NewRevisionValues } from './revision-repository';
import type { RevisionManifest } from './revision-types';
import type {
  SnapshotXmlInput,
  ParsedRevisionSnapshot,
} from '../generated-artifact-xml/artifact-xml-types';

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
