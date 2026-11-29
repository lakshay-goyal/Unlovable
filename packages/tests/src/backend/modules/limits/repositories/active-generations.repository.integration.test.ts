import { randomUUID } from 'node:crypto';

import { PostgresActiveGenerationsRepository } from 'backend/src/modules/limits/repositories/active-generations.repository.ts';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';

import * as schema from '@repo/database/schema';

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

describe.skipIf(!reachable)('PostgresActiveGenerationsRepository', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const database = drizzle(pool, { schema });
  const userId = randomUUID();
  const otherUserId = randomUUID();
  const planId = randomUUID();

  async function insertProjectWithThread(
    ownerId: string
  ): Promise<{ projectId: string; threadId: string }> {
    const projectId = randomUUID();
    const threadId = randomUUID();
    await pool.query(
      `insert into project (id, user_id, name, tech_stack) values ($1, $2, 'P', 'reactjs')`,
      [projectId, ownerId]
    );
    await pool.query(`insert into thread (id, project_id) values ($1, $2)`, [threadId, projectId]);
    return { projectId, threadId };
  }

  async function insertTurn(input: { ownerId: string; status: string }): Promise<string> {
    const { projectId, threadId } = await insertProjectWithThread(input.ownerId);
    const turnId = randomUUID();
    await pool.query(
      `insert into turn (id, project_id, thread_id, user_id, kind, status, job_id, user_message)
       values ($1, $2, $3, $4, 'edit', $5, $6, 'Make the header blue')`,
      [turnId, projectId, threadId, input.ownerId, input.status, randomUUID()]
    );
    return turnId;
  }

  async function insertLegacyCodeGeneration(input: {
    ownerId: string;
    status: string;
    turnId: string | null;
  }): Promise<void> {
    await pool.query(
      `insert into code_generation (id, plan_id, user_id, status, turn_id) values ($1, $2, $3, $4, $5)`,
      [randomUUID(), planId, input.ownerId, input.status, input.turnId]
    );
  }

  beforeAll(async () => {
    for (const id of [userId, otherUserId]) {
      await pool.query(
        `insert into "user" (id, name, email, email_verified, created_at, updated_at)
         values ($1, 'Quota test', $2, false, now(), now())`,
        [id, `${id}@example.com`]
      );
    }
    await pool.query(
      `insert into prompt_plan (id, user_id, prompt, tech_stack, mode) values ($1, $2, 'p', 'reactjs', 'fast')`,
      [planId, userId]
    );

    const runningTurnId = await insertTurn({ ownerId: userId, status: 'running' });
    await insertTurn({ ownerId: userId, status: 'completed' });
    await insertLegacyCodeGeneration({ ownerId: userId, status: 'queued', turnId: null });
    // Legacy row linked to the running turn: already counted through the turn (E15).
    await insertLegacyCodeGeneration({ ownerId: userId, status: 'running', turnId: runningTurnId });
    await insertLegacyCodeGeneration({ ownerId: userId, status: 'completed', turnId: null });
    // Another user's work never counts toward this user.
    await insertTurn({ ownerId: otherUserId, status: 'queued' });
  });

  afterAll(async () => {
    await pool.query(`delete from "user" where id = any($1)`, [[userId, otherUserId]]);
    await pool.end();
  });

  // TP15 (R9, E15)
  test('TP15 a running turn plus a queued legacy generation without a turn count as 2', async () => {
    const repository = new PostgresActiveGenerationsRepository(database);

    expect(await repository.countActiveGenerationsForUser(userId)).toBe(2);
  });
});
