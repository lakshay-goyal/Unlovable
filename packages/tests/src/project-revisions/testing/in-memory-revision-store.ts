import { createHash } from 'node:crypto';

import {
  EmptyRevisionError,
  RevisionConflictError,
  RevisionNotFoundError,
} from '@repo/project-revisions/src/revision-types.ts';

import type {
  CommitRevisionInput,
  CommittedRevision,
  RevisionFile,
  RevisionManifest,
  RevisionStore,
} from '@repo/shared-types/project-revisions/revision-types';

type StoredRevision = { projectId: string; files: RevisionFile[]; patch: string | null };

/** Revision store backed by Maps. Ids rev_1, rev_2… per instance; numbers per project. */
export class InMemoryRevisionStore implements RevisionStore {
  readonly headRevisionIdByProject = new Map<string, string>();
  readonly savedTurnTranscripts = new Map<string, string>();
  private readonly revisions = new Map<string, StoredRevision>();
  private readonly commitsByTurnId = new Map<string, CommittedRevision>();
  private readonly revisionCountByProject = new Map<string, number>();
  private nextRevisionNumber = 1;
  private nextCommitError: Error | null = null;

  failNextCommitWith(error: Error): void {
    this.nextCommitError = error;
  }

  async commitRevision(input: CommitRevisionInput): Promise<CommittedRevision> {
    if (this.nextCommitError) {
      const error = this.nextCommitError;
      this.nextCommitError = null;
      throw error;
    }

    const earlier = this.commitsByTurnId.get(input.turnId);
    if (earlier) return { ...earlier, wasAlreadyCommitted: true };

    const head = this.headRevisionIdByProject.get(input.projectId) ?? null;
    if (input.parentRevisionId !== head) {
      throw new RevisionConflictError(
        `Project ${input.projectId} head is ${head ?? 'empty'}, not ${input.parentRevisionId ?? 'empty'}.`
      );
    }

    const parentFiles = head ? (this.revisions.get(head)?.files ?? []) : [];
    const changedPaths = changedPathsBetween(parentFiles, input.files);
    if (head !== null && changedPaths.length === 0) {
      throw new EmptyRevisionError(`The change to project ${input.projectId} modifies no file.`);
    }

    const revisionId = `rev_${this.nextRevisionNumber}`;
    this.nextRevisionNumber += 1;
    const revisionNumber = (this.revisionCountByProject.get(input.projectId) ?? 0) + 1;
    this.revisionCountByProject.set(input.projectId, revisionNumber);
    const files = input.files.map((file) => ({ ...file }));
    this.revisions.set(revisionId, { projectId: input.projectId, files, patch: null });
    this.headRevisionIdByProject.set(input.projectId, revisionId);

    const committed: CommittedRevision = {
      revisionId,
      revisionNumber,
      snapshotKey: `memory/${input.projectId}/${revisionId}/snapshot.xml`,
      manifestKey: `memory/${input.projectId}/${revisionId}/manifest.json`,
      patchKey: null,
      sha256: sha256(JSON.stringify(sortedFiles(files))),
      bytes: files.reduce((total, file) => total + Buffer.byteLength(file.content), 0),
      fileCount: files.length,
      changedPaths,
      wasAlreadyCommitted: false,
    };
    this.commitsByTurnId.set(input.turnId, committed);
    return committed;
  }

  async loadRevisionFiles(input: {
    projectId: string;
    revisionId: string;
  }): Promise<RevisionFile[]> {
    return this.requireRevision(input).files.map((file) => ({ ...file }));
  }

  async loadRevisionManifest(input: {
    projectId: string;
    revisionId: string;
  }): Promise<RevisionManifest> {
    const revision = this.requireRevision(input);
    return {
      schema: 'unlovable/manifest@1',
      projectId: input.projectId,
      revisionId: input.revisionId,
      files: sortedFiles(revision.files).map((file) => ({
        path: file.path,
        sha256: sha256(file.content),
        bytes: Buffer.byteLength(file.content),
        language: 'plaintext',
      })),
    };
  }

  async loadRevisionPatch(input: {
    projectId: string;
    revisionId: string;
  }): Promise<string | null> {
    return this.requireRevision(input).patch;
  }

  async saveTurnTranscriptXml(input: {
    projectId: string;
    threadId: string;
    turnId: string;
    xml: string;
  }): Promise<string> {
    const key = `memory/${input.projectId}/threads/${input.threadId}/turns/${input.turnId}.xml`;
    this.savedTurnTranscripts.set(key, input.xml);
    return key;
  }

  private requireRevision(input: { projectId: string; revisionId: string }): StoredRevision {
    const revision = this.revisions.get(input.revisionId);
    if (!revision || revision.projectId !== input.projectId) {
      throw new RevisionNotFoundError(
        `Revision ${input.revisionId} is not in project ${input.projectId}.`
      );
    }
    return revision;
  }
}

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

function sortedFiles(files: RevisionFile[]): RevisionFile[] {
  return [...files].sort((left, right) => left.path.localeCompare(right.path));
}

/** Paths added, removed or changed between two file sets, sorted. */
function changedPathsBetween(before: RevisionFile[], after: RevisionFile[]): string[] {
  const beforeByPath = new Map(before.map((file) => [file.path, file.content]));
  const afterByPath = new Map(after.map((file) => [file.path, file.content]));
  const paths = new Set([...beforeByPath.keys(), ...afterByPath.keys()]);
  return [...paths].filter((path) => beforeByPath.get(path) !== afterByPath.get(path)).sort();
}
