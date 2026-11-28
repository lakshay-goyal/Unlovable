import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import * as schema from '@repo/db/schema';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';

import { PostgresGenerationStartRepository } from 'backend/src/modules/plans/repositories/generation-start.repository.ts';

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

/** Only turn updates carrying this exact message are refused, so other tests are unaffected. */
const REFUSED_TURN_MESSAGE = `refuse-turn-update-${randomUUID()}`;
const TRIGGER_FUNCTION = 'test_refuse_turn_update_fn';
const TRIGGER_NAME = 'test_refuse_turn_update';

describe.skipIf(!reachable)('PostgresGenerationStartRepository.markGenerationStartFailed', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const database = drizzle(pool, { schema });
  const repository = new PostgresGenerationStartRepository(database as never);
  const userId = randomUUID();

  beforeAll(async () => {
    await pool.query(
      `insert into "user" (id, name, email, email_verified, created_at, updated_at)
       values ($1, 'Mark failed test', $2, false, now(), now())`,
      [userId, `${userId}@example.com`]
    );
    await pool.query(
      `create or replace function ${TRIGGER_FUNCTION}() returns trigger as $$
       begin
         if new.error_message = '${REFUSED_TURN_MESSAGE}' then
           raise exception 'turn update refused by test trigger';
         end if;
         return new;
       end;
       $$ language plpgsql`
    );
    await pool.query(`drop trigger if exists ${TRIGGER_NAME} on turn`);
    await pool.query(
      `create trigger ${TRIGGER_NAME} before update on turn
       for each row execute function ${TRIGGER_FUNCTION}()`
    );
  });

  afterAll(async () => {
    await pool.query(`drop trigger if exists ${TRIGGER_NAME} on turn`);
    await pool.query(`drop function if exists ${TRIGGER_FUNCTION}()`);
    await pool.query(`delete from "user" where id = $1`, [userId]);
    await pool.end();
  });

  async function startGeneration() {
    const planId = randomUUID();
    await pool.query(
      `insert into prompt_plan (id, user_id, prompt, tech_stack, mode, status)
       values ($1, $2, 'Build a todo app', 'reactjs', 'plan', 'completed')`,
      [planId, userId]
    );
    const codeGenerationId = randomUUID();
    const turnId = randomUUID();
    await repository.createProjectThreadTurnAndCodeGeneration({
      userId,
      planId,
      projectName: 'Todo app',
      techStack: 'reactjs',
      prompt: 'Build a todo app',
      codeGenerationId,
      turnId,
      jobId: randomUUID(),
    });
    return { codeGenerationId, turnId };
  }

  async function statuses(codeGenerationId: string, turnId: string) {
    const generation = await pool.query<{ status: string }>(
      `select status from code_generation where id = $1`,
      [codeGenerationId]
    );
    const turnRow = await pool.query<{ status: string }>(`select status from turn where id = $1`, [
      turnId,
    ]);
    return { codeGeneration: generation.rows[0]!.status, turn: turnRow.rows[0]!.status };
  }

  // R5 — review finding F3
  test('marks the code generation and its turn failed together', async () => {
    // Arrange
    const { codeGenerationId, turnId } = await startGeneration();

    // Act
    await repository.markGenerationStartFailed({
      codeGenerationId,
      turnId,
      message: 'Redis queue unavailable.',
    });

    // Assert
    expect(await statuses(codeGenerationId, turnId)).toEqual({
      codeGeneration: 'failed',
      turn: 'failed',
    });
  });

  // R5 — review finding F3
  test('leaves the code generation queued when the turn update fails, so the two never disagree', async () => {
    // Arrange
    const { codeGenerationId, turnId } = await startGeneration();

    // Act
    const markFailed = repository.markGenerationStartFailed({
      codeGenerationId,
      turnId,
      message: REFUSED_TURN_MESSAGE,
    });

    // Assert
    await expect(markFailed).rejects.toThrow();
    expect(await statuses(codeGenerationId, turnId)).toEqual({
      codeGeneration: 'queued',
      turn: 'queued',
    });
  });
});
