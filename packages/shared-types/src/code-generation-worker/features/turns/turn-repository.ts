import type { TurnFailureReason } from '../../../index';
import type { db as defaultDatabase } from '@repo/database';
import type { project, turn } from '@repo/database/schema';

export type TurnStartResult = 'started' | 'already_running' | 'already_finished' | 'missing';

export type TurnRecord = typeof turn.$inferSelect;

export type ProjectRecord = typeof project.$inferSelect;

export interface TurnRepository {
  findTurnById(turnId: string): Promise<TurnRecord | null>;
  findProjectById(projectId: string): Promise<ProjectRecord | null>;
  markTurnAsRunningIfStillQueued(turnId: string): Promise<TurnStartResult>;
  markTurnAsCompleted(input: {
    turnId: string;
    resultRevisionId: string | null;
    assistantSummary: string | null;
    turnXmlKey: string | null;
  }): Promise<boolean>;
  markTurnAsFailed(input: {
    turnId: string;
    reason: TurnFailureReason;
    message: string;
  }): Promise<boolean>;
  listRecentTurnsForThread(input: { threadId: string; limit: number }): Promise<TurnRecord[]>;
  createRepairTurn(input: {
    projectId: string;
    threadId: string;
    userId: string;
    parentTurnId: string;
    baseRevisionId: string;
    repairAttempt: number;
    errorText: string;
  }): Promise<TurnRecord | null>;
}
export type Database = typeof defaultDatabase;
