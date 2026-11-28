/**
 * Pure helpers for StorageBackedRevisionStore: building everything a commit
 * writes (in memory, before any I/O), and turning a stored row back into the
 * `CommittedRevision` result callers see.
 */
import { randomUUID } from 'node:crypto';

import type { ParsedRevisionSnapshot, SnapshotXmlInput } from '@repo/artifact-xml';

import {
  buildRevisionManifestKey,
  buildRevisionPatchKey,
  buildRevisionSnapshotKey,
} from './revision-keys';
import { buildRevisionManifest, calculateSha256Hex } from './revision-manifest';
import type { NewRevisionValues, RevisionRecord } from './revision-repository';
import type {
  CommitRevisionInput,
  CommittedRevision,
  RevisionFile,
  RevisionManifest,
} from './revision-types';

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

export function prepareRevisionForCommit(input: {
  commit: CommitRevisionInput;
  files: RevisionFile[];
  patchText: string | null;
  changedPaths: string[];
  keyPrefix: string;
  createdAt: Date;
  snapshotCodec: RevisionSnapshotCodec;
  getLanguage(path: string): string;
}): PreparedRevision {
  const { projectId, parentRevisionId } = input.commit;
  const revisionId = randomUUID();
  const keyInput = { prefix: input.keyPrefix, projectId, revisionId };
  const manifest = buildRevisionManifest({
    projectId,
    revisionId,
    files: input.files,
    getLanguage: input.getLanguage,
  });
  const xml = input.snapshotCodec.serialize({
    projectId,
    revisionId,
    parentRevisionId,
    techStack: input.commit.techStack,
    title: input.commit.title,
    createdAt: input.createdAt.toISOString(),
    files: input.files.map((file) => ({ ...file, sha256: calculateSha256Hex(file.content) })),
  });
  // The checksum is of the uncompressed XML, so it does not depend on gzip settings.
  const gzippedSnapshot = Bun.gzipSync(Buffer.from(xml, 'utf8'));
  return {
    values: {
      id: revisionId,
      projectId,
      parentRevisionId,
      turnId: input.commit.turnId,
      source: input.commit.source,
      snapshotKey: buildRevisionSnapshotKey(keyInput),
      manifestKey: buildRevisionManifestKey(keyInput),
      patchKey: input.patchText === null ? null : buildRevisionPatchKey(keyInput),
      sha256: calculateSha256Hex(xml),
      bytes: gzippedSnapshot.byteLength,
      fileCount: input.files.length,
    },
    gzippedSnapshot,
    manifest,
    patchText: input.patchText,
    changedPaths: input.changedPaths,
  };
}

export function describeRevision(
  record: RevisionRecord,
  changedPaths: string[],
  wasAlreadyCommitted: boolean
): CommittedRevision {
  return {
    revisionId: record.id,
    revisionNumber: record.number,
    snapshotKey: record.snapshotKey,
    manifestKey: record.manifestKey,
    patchKey: record.patchKey,
    sha256: record.sha256,
    bytes: record.bytes,
    fileCount: record.fileCount,
    changedPaths,
    wasAlreadyCommitted,
  };
}

/** Paths that were added, removed or changed between two manifests, sorted. */
export function listChangedPathsBetweenManifests(
  parentManifest: RevisionManifest | null,
  manifest: RevisionManifest
): string[] {
  const parentShaByPath = new Map<string, string>();
  for (const entry of parentManifest?.files ?? []) {
    parentShaByPath.set(entry.path, entry.sha256);
  }
  const shaByPath = new Map<string, string>();
  for (const entry of manifest.files) {
    shaByPath.set(entry.path, entry.sha256);
  }

  const allPaths = new Set([...parentShaByPath.keys(), ...shaByPath.keys()]);
  const changedPaths = [...allPaths].filter(
    (path) => parentShaByPath.get(path) !== shaByPath.get(path)
  );
  return changedPaths.sort();
}
