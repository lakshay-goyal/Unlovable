import type { CodeGenerationDetailRow } from './code-generations.repository';
import type { db } from '@repo/database';

export type ProjectHead = {
  id: string;
  headRevisionId: string | null;
  techStack: string;
  name: string;
};

export type BackfillClaimResult =
  | { status: 'claimed'; projectId: string; threadId: string; turnId: string }
  | { status: 'already_linked'; projectId: string };

export type CreatedGenerationRecords = {
  project: {
    id: string;
    name: string;
    techStack: string;
    headRevisionId: string | null;
  };
  threadId: string;
  turn: { id: string; jobId: string };
  codeGeneration: CodeGenerationDetailRow;
};

export interface GenerationStartRepository {
  /** One transaction; reuses the plan's head-less project. */
  createProjectThreadTurnAndCodeGeneration(input: {
    userId: string;
    planId: string;
    projectName: string;
    techStack: string;
    prompt: string;
    codeGenerationId: string;
    turnId: string;
    jobId: string;
  }): Promise<CreatedGenerationRecords>;
  markGenerationStartFailed(input: {
    codeGenerationId: string;
    turnId: string;
    message: string;
  }): Promise<void>;
  findProjectHead(projectId: string): Promise<ProjectHead | null>;
  createBackfillProjectAndClaimCodeGeneration(input: {
    userId: string;
    codeGenerationId: string;
    planId: string;
    projectName: string;
    techStack: string;
    prompt: string;
    turnId: string;
    jobId: string;
  }): Promise<BackfillClaimResult>;
  completeBackfillTurn(input: { turnId: string; resultRevisionId: string }): Promise<void>;
  /**
   * Fails the backfill turn. When the project never got a revision it is archived and the
   * code generation row is unlinked, so a later restore claims the row again instead of
   * finding a project without a head forever.
   */
  failBackfillTurn(input: {
    turnId: string;
    message: string;
    projectId: string;
    codeGenerationId: string;
  }): Promise<void>;
}

export class BackfillLostRaceError extends Error {
  constructor() {
    super('Another backfill linked this code generation first.');
    this.name = 'BackfillLostRaceError';
  }
}
export type Database = typeof db;
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
