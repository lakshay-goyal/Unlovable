import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { PostgresStalePlanRowsRepository } from 'plan-events-gateway/src/maintenance/stale-plan-rows.repository.ts';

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
const MESSAGE = 'This plan took too long and was stopped. Please try again.';

describe.skipIf(!reachable)('PostgresStalePlanRowsRepository', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const database = drizzle(pool, { schema });
  const repository = new PostgresStalePlanRowsRepository(database);
  const userId = randomUUID();
  const now = Date.now();
  const minutesAgo = (minutes: number) => new Date(now - minutes * 60_000);

  async function insertPlan(status: string, updatedAt: Date): Promise<string> {
    const id = randomUUID();
    await pool.query(
      `insert into prompt_plan (id, job_id, user_id, prompt, tech_stack, mode, status, updated_at)
       values ($1, $2, $3, 'p', 'reactjs', 'plan', $4, $5)`,
      [id, `job-${id}`, userId, status, updatedAt]
    );
    return id;
  }

  async function planRow(id: string) {
    const result = await pool.query(`select * from prompt_plan where id = $1`, [id]);
    return result.rows[0] as Record<string, unknown>;
  }

  beforeAll(async () => {
    await pool.query(
      `insert into "user" (id, name, email, email_verified, created_at, updated_at)
       values ($1, 'Plan reaper test', $2, false, now(), now())`,
      [userId, `${userId}@example.com`]
    );
  });

  afterAll(async () => {
    await pool.query(`delete from "user" where id = $1`, [userId]);
    await pool.end();
  });

  // TP09 (R9, R10)
  test('TP09 failStalePlans moves stale active plans once and never touches completed or fresh ones', async () => {
    const staleRunning = await insertPlan('running', minutesAgo(16));
    const staleQueued = await insertPlan('queued', minutesAgo(30));
    const freshRunning = await insertPlan('running', minutesAgo(14));
    const staleCompleted = await insertPlan('completed', minutesAgo(300));
    const staleSaved = await insertPlan('saved', minutesAgo(300));

    const moved = await repository.failStalePlans({
      updatedBefore: minutesAgo(15),
      message: MESSAGE,
    });

    const movedIds = moved.map((row) => row.planId);
    expect(movedIds).toContain(staleRunning);
    expect(movedIds).toContain(staleQueued);
    expect(movedIds).not.toContain(freshRunning);
    expect(movedIds).not.toContain(staleCompleted);
    expect(movedIds).not.toContain(staleSaved);
    expect(moved.find((row) => row.planId === staleRunning)).toEqual({
      planId: staleRunning,
      jobId: `job-${staleRunning}`,
    });
    expect(await planRow(staleRunning)).toMatchObject({ status: 'failed', error_message: MESSAGE });
    expect((await planRow(staleRunning)).completed_at).not.toBeNull();
    expect((await planRow(staleCompleted)).status).toBe('completed');
    expect((await planRow(freshRunning)).status).toBe('running');

    const secondPass = await repository.failStalePlans({
      updatedBefore: minutesAgo(15),
      message: MESSAGE,
    });
    expect(secondPass.map((row) => row.planId)).not.toContain(staleRunning);
  });
});
