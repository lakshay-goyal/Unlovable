import { randomUUID } from 'node:crypto';

import { llmCall } from '@repo/database/schema';

import type {
  Database,
  LlmCallLedger,
  LlmCallLedgerEntry,
} from '@repo/shared-types/code-generation-worker/features/llm/ledger/llm-call-ledger-repository';

/** Writes ledger rows to Postgres. The shared client loads lazily (same as PostgresTurnRepository). */
export class PostgresLlmCallLedger implements LlmCallLedger {
  constructor(private readonly injectedDatabase?: Database) {}

  async recordLlmCall(entry: LlmCallLedgerEntry): Promise<void> {
    const database = await this.getDatabase();
    await database.insert(llmCall).values({ id: randomUUID(), ...entry });
  }

  private async getDatabase(): Promise<Database> {
    return this.injectedDatabase ?? (await import('@repo/database')).db;
  }
}
