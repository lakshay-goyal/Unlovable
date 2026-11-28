import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import * as schema from '@repo/db/schema';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';

import { PostgresProjectPreviewRepository } from 'backend/src/modules/projects/repositories/project-preview.repository.ts';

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

describe.skipIf(!reachable)('PostgresProjectPreviewRepository', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const database = drizzle(pool, { schema });
  const repository = new PostgresProjectPreviewRepository(database as never);
  const userId = randomUUID();
  const projectId = randomUUID();
  const heartbeatAt = new Date('2026-11-28T10:00:00.000Z');

  async function insertSession(status: string, revisionId: string | null = null): Promise<string> {
    const id = randomUUID();
    await pool.query(
      `insert into preview_session (id, project_id, user_id, revision_id, template_alias, status)
       values ($1, $2, $3, $4, 'unlovable-vite', $5)`,
      [id, projectId, userId, revisionId, status]
    );
    return id;
  }

  async function heartbeatOf(sessionId: string): Promise<Date | null> {
    const result = await pool.query<{ last_heartbeat_at: Date | null }>(
      `select last_heartbeat_at from preview_session where id = $1`,
      [sessionId]
    );
    return result.rows[0]?.last_heartbeat_at ?? null;
  }

  beforeAll(async () => {
    await pool.query(
      `insert into "user" (id, name, email, email_verified, created_at, updated_at)
       values ($1, 'Preview test', $2, false, now(), now())`,
      [userId, `${userId}@example.com`]
    );
    await pool.query(
      `insert into project (id, user_id, name, tech_stack) values ($1, $2, 'P', 'reactjs')`,
      [projectId, userId]
    );
  });

  beforeEach(async () => {
    await pool.query(`delete from preview_session where project_id = $1`, [projectId]);
  });

  afterAll(async () => {
    await pool.query(`delete from "user" where id = $1`, [userId]);
    await pool.end();
  });

  // TP16 (R7)
  test('TP16 a heartbeat updates the active session and returns it', async () => {
    const stoppedId = await insertSession('stopped');
    const activeId = await insertSession('paused', 'revision-1');

    const updated = await repository.recordPreviewHeartbeat({ projectId, now: heartbeatAt });

    expect(updated?.id).toBe(activeId);
    expect(updated?.status).toBe('paused');
    expect(updated?.revisionId).toBe('revision-1');
    expect(updated?.lastHeartbeatAt?.toISOString()).toBe(heartbeatAt.toISOString());
    expect((await heartbeatOf(activeId))?.toISOString()).toBe(heartbeatAt.toISOString());
    expect(await heartbeatOf(stoppedId)).toBeNull();
  });

  test('TP16 a heartbeat with only stopped or failed sessions updates nothing and returns null', async () => {
    const stoppedId = await insertSession('stopped');
    const failedId = await insertSession('failed');

    expect(await repository.recordPreviewHeartbeat({ projectId, now: heartbeatAt })).toBeNull();
    expect(await heartbeatOf(stoppedId)).toBeNull();
    expect(await heartbeatOf(failedId)).toBeNull();
  });

  test('TP16 the active session is found and stopped ones are ignored', async () => {
    await insertSession('stopped');
    const activeId = await insertSession('creating');

    expect((await repository.findActivePreviewSession(projectId))?.id).toBe(activeId);
  });

  test('TP16 no active session is found when only stopped sessions exist', async () => {
    await insertSession('stopped');

    expect(await repository.findActivePreviewSession(projectId)).toBeNull();
  });
});
