import { randomUUID } from 'node:crypto';

import type { db as defaultDatabase } from '@repo/db';
import { llmCall } from '@repo/db/schema';

import type { LlmCallPurpose } from './llm-types';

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

type Database = Pick<typeof defaultDatabase, 'insert'>;

/** Writes ledger rows to Postgres. The shared client loads lazily (same as PostgresTurnRepository). */
export class PostgresLlmCallLedger implements LlmCallLedger {
  constructor(private readonly injectedDatabase?: Database) {}

  async recordLlmCall(entry: LlmCallLedgerEntry): Promise<void> {
    const database = await this.getDatabase();
    await database.insert(llmCall).values({ id: randomUUID(), ...entry });
  }

  private async getDatabase(): Promise<Database> {
    return this.injectedDatabase ?? (await import('@repo/db')).db;
  }
}
