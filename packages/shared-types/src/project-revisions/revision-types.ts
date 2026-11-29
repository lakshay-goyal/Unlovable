import type { TechStack } from '../index';
import type { RevisionSource } from '../projects';

export type RevisionFile = { path: string; content: string };

export type RevisionManifestEntry = {
  path: string;
  sha256: string;
  bytes: number;
  language: string;
};

export type RevisionManifest = {
  schema: 'unlovable/manifest@1';
  projectId: string;
  revisionId: string;
  files: RevisionManifestEntry[];
};

export type CommitRevisionInput = {
  projectId: string;
  turnId: string;
  parentRevisionId: string | null;
  source: RevisionSource;
  techStack: TechStack;
  title: string;
  files: RevisionFile[];
};

export type CommittedRevision = {
  revisionId: string;
  revisionNumber: number;
  snapshotKey: string;
  manifestKey: string;
  patchKey: string | null;
  sha256: string;
  bytes: number;
  fileCount: number;
  changedPaths: string[];
  wasAlreadyCommitted: boolean;
};

export interface RevisionStore {
  commitRevision(input: CommitRevisionInput): Promise<CommittedRevision>;
  loadRevisionFiles(input: { projectId: string; revisionId: string }): Promise<RevisionFile[]>;
  loadRevisionManifest(input: { projectId: string; revisionId: string }): Promise<RevisionManifest>;
  loadRevisionPatch(input: { projectId: string; revisionId: string }): Promise<string | null>;
  saveTurnTranscriptXml(input: {
    projectId: string;
    threadId: string;
    turnId: string;
    xml: string;
  }): Promise<string>;
}

export type EditMatchStrategy = 'exact' | 'whitespace' | 'fuzzy';

export type FileEditOutcome =
  | {
      path: string;
      status: 'applied';
      strategy: EditMatchStrategy | 'create' | 'rewrite' | 'delete';
    }
  | {
      path: string;
      status: 'failed';
      reason:
        | 'search_not_found'
        | 'search_ambiguous'
        | 'file_missing'
        | 'file_already_exists'
        | 'invalid_path';
      failedBlockIndex: number | null;
    };

export type ApplyFileEditsResult = {
  files: RevisionFile[];
  outcomes: FileEditOutcome[];
  changedPaths: string[];
};

export class RevisionConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RevisionConflictError';
  }
}

export class EmptyRevisionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EmptyRevisionError';
  }
}

export class RevisionNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RevisionNotFoundError';
  }
}

export class RevisionIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RevisionIntegrityError';
  }
}

export class InvalidRevisionFilePathError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidRevisionFilePathError';
  }
}
