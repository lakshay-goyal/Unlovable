import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { PostgresTurnRepository } from 'code-generation-worker/src/features/turns/turn-repository.ts';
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

describe.skipIf(!reachable)('PostgresTurnRepository.listRecentTurnsForThread', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const database = drizzle(pool, { schema });
  const repository = new PostgresTurnRepository(database);
  const userId = randomUUID();
  const projectId = randomUUID();

  async function createThread(): Promise<string> {
    const threadId = randomUUID();
    await pool.query(`insert into thread (id, project_id) values ($1, $2)`, [threadId, projectId]);
    return threadId;
  }

  // Raw insert with an explicit created_at, already failed so the one-active index never blocks the next row.
  async function insertFailedTurn(input: {
    id: string;
    threadId: string;
    repairAttempt: number;
    createdAt: string;
  }): Promise<void> {
    await pool.query(
      `insert into turn (id, project_id, thread_id, user_id, kind, status, job_id, user_message,
                         repair_attempt, created_at, updated_at)
       values ($1, $2, $3, $4, 'repair', 'failed', $5, 'Automatic repair: the preview failed to start.',
               $6, $7, $7)`,
      [
        input.id,
        projectId,
        input.threadId,
        userId,
        randomUUID(),
        input.repairAttempt,
        input.createdAt,
      ]
    );
  }

  beforeAll(async () => {
    await pool.query(
      `insert into "user" (id, name, email, email_verified, created_at, updated_at)
       values ($1, 'Turn ordering test', $2, false, now(), now())`,
      [userId, `${userId}@example.com`]
    );
    await pool.query(
      `insert into project (id, user_id, name, tech_stack) values ($1, $2, 'P', 'reactjs')`,
      [projectId, userId]
    );
  });

  afterAll(async () => {
    await pool.query(`delete from "user" where id = $1`, [userId]);
    await pool.end();
  });

  // TP47 (R9) — Postgres half of the ordering check.
  test('TP47 recent turns for a thread come newest first, limited', async () => {
    const threadId = await createThread();
    await insertFailedTurn({
      id: randomUUID(),
      threadId,
      repairAttempt: 1,
      createdAt: '2026-03-01T10:00:00.000Z',
    });
    await insertFailedTurn({
      id: randomUUID(),
      threadId,
      repairAttempt: 2,
      createdAt: '2026-03-01T10:00:01.000Z',
    });
    await insertFailedTurn({
      id: randomUUID(),
      threadId,
      repairAttempt: 3,
      createdAt: '2026-03-01T10:00:02.000Z',
    });

    const recent = await repository.listRecentTurnsForThread({ threadId, limit: 2 });

    expect(recent.map((turn) => turn.repairAttempt)).toEqual([3, 2]);
  });

  test('TP47 turns with the same created_at come back in a stable order (id descending)', async () => {
    const threadId = await createThread();
    const sameTimestamp = '2026-03-02T10:00:00.000Z';
    const lowerId = `a-${randomUUID()}`;
    const higherId = `b-${randomUUID()}`;
    await insertFailedTurn({ id: lowerId, threadId, repairAttempt: 1, createdAt: sameTimestamp });
    await insertFailedTurn({ id: higherId, threadId, repairAttempt: 2, createdAt: sameTimestamp });

    const recent = await repository.listRecentTurnsForThread({ threadId, limit: 2 });

    expect(recent.map((turn) => turn.id)).toEqual([higherId, lowerId]);
  });
});
