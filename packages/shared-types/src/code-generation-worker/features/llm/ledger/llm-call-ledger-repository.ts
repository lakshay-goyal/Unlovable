import type { LlmCallPurpose } from '../llm-types';
import type { db as defaultDatabase } from '@repo/database';

/** One row per streamChatCompletion call: what was asked, which model answered, what it cost. */
export type LlmCallLedgerEntry = {
  turnId: string | null;
  codeGenerationId: string | null;
  purpose: LlmCallPurpose;
  model: string;
  promptVersion: string;
  status: 'succeeded' | 'failed';
  finishReason: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  costUsd: number | null;
  latencyMs: number;
  timeToFirstTokenMs: number | null;
  continuationCount: number;
  errorMessage: string | null;
};

export interface LlmCallLedger {
  recordLlmCall(entry: LlmCallLedgerEntry): Promise<void>;
}
export type Database = Pick<typeof defaultDatabase, 'insert'>;
