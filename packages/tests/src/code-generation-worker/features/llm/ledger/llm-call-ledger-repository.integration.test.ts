import { randomUUID } from 'node:crypto';

import { afterAll, describe, expect, test } from 'bun:test';
import { PostgresLlmCallLedger } from 'code-generation-worker/src/features/llm/ledger/llm-call-ledger-repository.ts';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';

import * as schema from '@repo/database/schema';

import type { LlmCallLedgerEntry } from '@repo/shared-types/code-generation-worker/features/llm/ledger/llm-call-ledger-repository';

// Integration test: needs `docker compose up -d postgres` and `db:migrate`. Skips when Postgres is unreachable.
const databaseUrl =
  process.env.DATABASE_URL?.replace('@postgres:5432', '@localhost:5434') ??
  'postgresql://unlovable:unlovable@localhost:5434/unlovable';

async function postgresIsReachable(): Promise<boolean> {
  const client = new pg.Client({ connectionString: databaseUrl, connectionTimeoutMillis: 1_500 });
  try {
    await client.connect();
    return true;
  } catch {
    return false;
  } finally {
    await client.end().catch(() => undefined);
  }
}

const reachable = await postgresIsReachable();

describe.skipIf(!reachable)('PostgresLlmCallLedger', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const database = drizzle(pool, { schema });
  const ledger = new PostgresLlmCallLedger(database);
  const codeGenerationIds: string[] = [];

  afterAll(async () => {
    await pool.query(`delete from llm_call where code_generation_id = any($1)`, [
      codeGenerationIds,
    ]);
    await pool.end();
  });

  // TP25 (R12, R13)
  test('TP25 a recorded call can be read back with the same values, turn id null', async () => {
    const codeGenerationId = randomUUID();
    codeGenerationIds.push(codeGenerationId);
    const entry: LlmCallLedgerEntry = {
      turnId: null,
      codeGenerationId,
      purpose: 'edit',
      model: 'moonshotai/kimi-k2.5',
      promptVersion: 'edit-v1',
      status: 'succeeded',
      finishReason: 'stop',
      inputTokens: 240,
      outputTokens: 80,
      costUsd: 0.015,
      latencyMs: 1_234,
      timeToFirstTokenMs: 210,
      continuationCount: 1,
      errorMessage: null,
    };

    await ledger.recordLlmCall(entry);

    const result = await pool.query<Record<string, unknown>>(
      `select id, turn_id, code_generation_id, purpose, model, prompt_version, status, finish_reason,
              input_tokens, output_tokens, cost_usd, latency_ms, time_to_first_token_ms,
              continuation_count, error_message, created_at
         from llm_call where code_generation_id = $1`,
      [codeGenerationId]
    );
    expect(result.rows).toHaveLength(1);
    const row = result.rows[0]!;
    expect(typeof row.id).toBe('string');
    expect(row.created_at).toBeInstanceOf(Date);
    expect(row).toMatchObject({
      turn_id: null,
      code_generation_id: codeGenerationId,
      purpose: 'edit',
      model: 'moonshotai/kimi-k2.5',
      prompt_version: 'edit-v1',
      status: 'succeeded',
      finish_reason: 'stop',
      input_tokens: 240,
      output_tokens: 80,
      cost_usd: 0.015,
      latency_ms: 1_234,
      time_to_first_token_ms: 210,
      continuation_count: 1,
      error_message: null,
    });
  });

  // TP25 (R12)
  test('TP25 a failed call with null usage is stored with its error message', async () => {
    const codeGenerationId = randomUUID();
    codeGenerationIds.push(codeGenerationId);

    await ledger.recordLlmCall({
      turnId: null,
      codeGenerationId,
      purpose: 'create',
      model: 'anthropic/claude-sonnet-5-5',
      promptVersion: 'create-v3',
      status: 'failed',
      finishReason: null,
      inputTokens: null,
      outputTokens: null,
      costUsd: null,
      latencyMs: 0,
      timeToFirstTokenMs: null,
      continuationCount: 0,
      errorMessage: 'missing_api_key: OPENROUTER_API_KEY is required to call the model.',
    });

    const result = await pool.query<Record<string, unknown>>(
      `select status, input_tokens, cost_usd, error_message from llm_call where code_generation_id = $1`,
      [codeGenerationId]
    );
    expect(result.rows).toEqual([
      {
        status: 'failed',
        input_tokens: null,
        cost_usd: null,
        error_message: 'missing_api_key: OPENROUTER_API_KEY is required to call the model.',
      },
    ]);
  });
});
