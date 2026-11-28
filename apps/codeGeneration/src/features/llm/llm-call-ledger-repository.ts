import { randomUUID } from 'node:crypto';

import type { db as defaultDatabase } from '@repo/db';
import { llmCall } from '@repo/db/schema';
import type {
  LlmCallLedger,
  LlmCallLedgerEntry,
} from '@repo/types/codeGeneration/features/llm/llm-call-ledger-repository';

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
