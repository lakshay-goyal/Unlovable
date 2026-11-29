import type { db } from '@repo/database';

export type StaleTurnRow = {
  turnId: string;
  projectId: string;
  codeGenerationId: string | null;
};

export type FailedCodeGenerationRow = {
  codeGenerationId: string;
  jobId: string | null;
  planId: string;
};

export type FailedPreviewSessionRow = {
  sessionId: string;
  projectId: string;
  revisionId: string | null;
};

export interface StaleCodegenRowsRepository {
  failStaleTurns(input: {
    startedBefore: Date;
    queuedBefore: Date;
    message: string;
  }): Promise<StaleTurnRow[]>;
  failCodeGenerationIfActive(input: {
    codeGenerationId: string;
    message: string;
  }): Promise<FailedCodeGenerationRow | null>;
  failStaleLegacyCodeGenerations(input: {
    updatedBefore: Date;
    message: string;
  }): Promise<FailedCodeGenerationRow[]>;
  failStalePreviewCreations(input: {
    updatedBefore: Date;
    message: string;
  }): Promise<FailedPreviewSessionRow[]>;
}
export type Database = Pick<typeof db, 'update'>;
