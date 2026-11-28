/**
 * Where each revision object lives in blob storage. Every revision gets its own
 * folder named after its id, so nothing is ever written over.
 */

type RevisionKeyInput = { prefix: string; projectId: string; revisionId: string };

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
