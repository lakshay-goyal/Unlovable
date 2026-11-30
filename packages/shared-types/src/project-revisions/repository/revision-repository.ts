import type { RevisionSource } from '../../projects';
import type { db as defaultDatabase } from '@repo/database';
import type { revision } from '@repo/database/schema';

export type NewRevisionValues = {
  id: string;
  projectId: string;
  parentRevisionId: string | null;
  turnId: string;
  source: RevisionSource;
  snapshotKey: string;
  manifestKey: string;
  patchKey: string | null;
  sha256: string;
  bytes: number;
  fileCount: number;
};

export type RevisionRecord = typeof revision.$inferSelect;

export type InsertRevisionResult =
  | { status: 'inserted'; revision: RevisionRecord }
  | { status: 'turn_already_committed'; revision: RevisionRecord };

export interface RevisionRepository {
  findRevisionByTurnId(turnId: string): Promise<RevisionRecord | null>;
  findRevisionInProject(input: {
    projectId: string;
    revisionId: string;
  }): Promise<RevisionRecord | null>;
  /** Throws RevisionConflictError when HEAD moved or the project row is missing. */
  insertRevisionAndMoveProjectHead(values: NewRevisionValues): Promise<InsertRevisionResult>;
}
export type Database = typeof defaultDatabase;
