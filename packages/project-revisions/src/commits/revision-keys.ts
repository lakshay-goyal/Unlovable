import type { RevisionKeyInput } from '@repo/shared-types/project-revisions/commits/revision-keys';

function buildRevisionFolder(input: RevisionKeyInput): string {
  return `${input.prefix}/${input.projectId}/revisions/${input.revisionId}`;
}

export function buildRevisionSnapshotKey(input: RevisionKeyInput): string {
  return `${buildRevisionFolder(input)}/snapshot.xml.gz`;
}

export function buildRevisionManifestKey(input: RevisionKeyInput): string {
  return `${buildRevisionFolder(input)}/manifest.json`;
}

export function buildRevisionPatchKey(input: RevisionKeyInput): string {
  return `${buildRevisionFolder(input)}/patch.diff`;
}

export function buildTurnTranscriptKey(input: {
  prefix: string;
  projectId: string;
  threadId: string;
  turnId: string;
}): string {
  return `${input.prefix}/${input.projectId}/threads/${input.threadId}/turns/${input.turnId}.xml`;
}
