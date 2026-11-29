import type {
  RevisionBuildStatus,
  RevisionSource,
  TurnFailureReason,
  TurnKind,
  TurnStatus,
} from '../../../../projects';
import type { db } from '@repo/database';

export type ProjectForTurnRow = {
  id: string;
  userId: string;
  techStack: string;
  headRevisionId: string | null;
  name: string;
};

export type ThreadRow = { id: string; projectId: string };

export type TurnRow = {
  id: string;
  projectId: string;
  threadId: string;
  kind: TurnKind;
  status: TurnStatus;
  jobId: string;
  userMessage: string;
  assistantSummary: string | null;
  baseRevisionId: string | null;
  resultRevisionId: string | null;
  parentTurnId: string | null;
  repairAttempt: number;
  failureReason: TurnFailureReason | null;
  errorMessage: string | null;
  createdAt: Date;
  startedAt: Date | null;
  completedAt: Date | null;
};

export type RevisionInProjectRow = {
  id: string;
  projectId: string;
  number: number;
  parentRevisionId: string | null;
  turnId: string | null;
  source: RevisionSource;
  fileCount: number;
  bytes: number;
  sha256: string;
  buildStatus: RevisionBuildStatus;
  createdAt: Date;
};

export type InsertTurnInput = {
  projectId: string;
  threadId: string;
  userId: string;
  baseRevisionId: string;
  userMessage: string;
  jobId: string;
};

export interface ProjectTurnsRepository {
  findOwnedProjectForTurns(input: {
    userId: string;
    projectId: string;
  }): Promise<ProjectForTurnRow | null>;
  findThreadInProject(input: { projectId: string; threadId: string }): Promise<ThreadRow | null>;
  findDefaultThreadForProject(projectId: string): Promise<ThreadRow | null>;
  findRevisionInProject(input: {
    projectId: string;
    revisionId: string;
  }): Promise<RevisionInProjectRow | null>;
  insertQueuedEditTurn(input: InsertTurnInput): Promise<TurnRow>;
  insertRunningRevertTurn(input: InsertTurnInput): Promise<TurnRow>;
  markTurnAsCompleted(input: {
    turnId: string;
    resultRevisionId: string;
    assistantSummary: string;
  }): Promise<TurnRow | null>;
  markTurnAsFailed(input: {
    turnId: string;
    reason: TurnFailureReason;
    message: string;
  }): Promise<TurnRow | null>;
}

export class ActiveTurnAlreadyExistsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ActiveTurnAlreadyExistsError';
  }
}
export type Database = typeof db;
