import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { PostgresPreviewSessionRepository } from 'code-generation-worker/src/features/preview/sessions/preview-session-repository.ts';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';

import * as schema from '@repo/database/schema';

// Spec 08 (001-architecture-revamp) TP31. Integration test: needs `docker compose up -d postgres`
// and `db:migrate`. Skips when Postgres is unreachable.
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

describe.skipIf(!reachable)('PostgresPreviewSessionRepository', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const database = drizzle(pool, { schema });
  const repository = new PostgresPreviewSessionRepository(database);
  const userId = randomUUID();

  async function createProject(): Promise<string> {
    const projectId = randomUUID();
    await pool.query(
      `insert into project (id, user_id, name, tech_stack) values ($1, $2, 'P', 'reactjs')`,
      [projectId, userId]
    );
    return projectId;
  }

  beforeAll(async () => {
    await pool.query(
      `insert into "user" (id, name, email, email_verified, created_at, updated_at)
       values ($1, 'Preview test', $2, false, now(), now())`,
      [userId, `${userId}@example.com`]
    );
  });

  afterAll(async () => {
    await pool.query(`delete from "user" where id = $1`, [userId]);
    await pool.end();
  });

  test('TP31 inserting a second creating session while one is active returns the existing row', async () => {
    const projectId = await createProject();
    const now = new Date();

    const first = await repository.insertCreatingPreviewSession({
      projectId,
      userId,
      templateAlias: 'unlovable-vite-dev',
      now,
    });
    const second = await repository.insertCreatingPreviewSession({
      projectId,
      userId,
      templateAlias: 'unlovable-vite-dev',
      now,
    });

    expect(first.status).toBe('creating');
    expect(second.id).toBe(first.id);
    expect((await repository.findActivePreviewSessionForProject(projectId))?.id).toBe(first.id);
  });

  test('TP31 status writes only move active rows', async () => {
    const projectId = await createProject();
    const now = new Date();
    const session = await repository.insertCreatingPreviewSession({
      projectId,
      userId,
      templateAlias: 'unlovable-vite-dev',
      now,
    });
    await repository.setPreviewSessionSandboxId({ sessionId: session.id, sandboxId: 'sbx-1', now });
    await repository.markPreviewSessionStopped({ sessionId: session.id, endedAt: now });

    await repository.markPreviewSessionReady({
      sessionId: session.id,
      revisionId: 'rev-1',
      previewUrl: 'https://3000-sbx-1.e2b.app',
      port: 3000,
      packageJsonSha256: null,
      readyAt: now,
    });
    await repository.markPreviewSessionFailed({
      sessionId: session.id,
      errorMessage: 'late failure',
      endedAt: now,
    });

    const { rows } = await pool.query(
      `select status, sandbox_id, preview_url, error_message from preview_session where id = $1`,
      [session.id]
    );
    expect(rows[0]).toEqual({
      status: 'stopped',
      sandbox_id: 'sbx-1',
      preview_url: null,
      error_message: null,
    });
    expect(await repository.findActivePreviewSessionForProject(projectId)).toBeNull();

    const replacement = await repository.insertCreatingPreviewSession({
      projectId,
      userId,
      templateAlias: 'unlovable-vite-dev',
      now,
    });
    expect(replacement.id).not.toBe(session.id);
  });
});
