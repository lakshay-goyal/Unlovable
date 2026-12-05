import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { PostgresPresenceSessionRepository } from 'code-generation-worker/src/features/preview-presence/presence-session-repository.ts';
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

describe.skipIf(!reachable)('PostgresPresenceSessionRepository', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const database = drizzle(pool, { schema });
  const repository = new PostgresPresenceSessionRepository(database);
  const userId = randomUUID();

  async function createProject(headRevisionId: string | null = null): Promise<string> {
    const projectId = randomUUID();
    await pool.query(
      `insert into project (id, user_id, name, tech_stack, head_revision_id)
       values ($1, $2, 'Presence', 'reactjs', $3)`,
      [projectId, userId, headRevisionId]
    );
    return projectId;
  }

  async function createSession(
    projectId: string,
    status: 'creating' | 'ready' | 'paused' | 'stopped' | 'failed',
    sandboxId: string | null = `sandbox-${randomUUID()}`
  ): Promise<string> {
    const sessionId = randomUUID();
    await pool.query(
      `insert into preview_session (id, project_id, user_id, sandbox_id, template_alias, status)
       values ($1, $2, $3, $4, 'unlovable-vite', $5)`,
      [sessionId, projectId, userId, sandboxId, status]
    );
    return sessionId;
  }

  async function readSession(sessionId: string) {
    const result = await pool.query(
      `select status, paused_at, ended_at, last_heartbeat_at from preview_session where id = $1`,
      [sessionId]
    );
    return result.rows[0] as {
      status: string;
      paused_at: Date | null;
      ended_at: Date | null;
      last_heartbeat_at: Date | null;
    };
  }

  beforeAll(async () => {
    await pool.query(
      `insert into "user" (id, name, email, email_verified, created_at, updated_at)
       values ($1, 'Presence test', $2, false, now(), now())`,
      [userId, `${userId}@example.com`]
    );
  });

  afterAll(async () => {
    await pool.query(`delete from "user" where id = $1`, [userId]);
    await pool.end();
  });

  // TP23 (R4)
  test('TP23 only a ready session can be marked paused, and only once', async () => {
    const readyProject = await createProject();
    const creatingProject = await createProject();
    const ready = await createSession(readyProject, 'ready');
    const creating = await createSession(creatingProject, 'creating');
    const pausedAt = new Date('2026-11-28T12:00:00.000Z');

    expect(await repository.markPreviewSessionPaused({ sessionId: ready, pausedAt })).toBe(true);
    expect(await repository.markPreviewSessionPaused({ sessionId: ready, pausedAt })).toBe(false);
    expect(await repository.markPreviewSessionPaused({ sessionId: creating, pausedAt })).toBe(
      false
    );

    expect(await readSession(ready)).toMatchObject({ status: 'paused', paused_at: pausedAt });
    expect((await readSession(creating)).status).toBe('creating');
  });

  // TP23 (R5)
  test('TP23 only an active session can be marked stopped', async () => {
    const pausedProject = await createProject();
    const failedProject = await createProject();
    const paused = await createSession(pausedProject, 'paused');
    const failed = await createSession(failedProject, 'failed');
    const endedAt = new Date('2026-11-28T13:00:00.000Z');

    expect(await repository.markPreviewSessionStopped({ sessionId: paused, endedAt })).toBe(true);
    expect(await repository.markPreviewSessionStopped({ sessionId: paused, endedAt })).toBe(false);
    expect(await repository.markPreviewSessionStopped({ sessionId: failed, endedAt })).toBe(false);

    expect(await readSession(paused)).toMatchObject({ status: 'stopped', ended_at: endedAt });
    expect((await readSession(failed)).status).toBe('failed');
  });

  // TP23 (R9)
  test('TP23 a heartbeat touches only the active session of the project', async () => {
    const projectId = await createProject('revision-9');
    const oldStopped = await createSession(projectId, 'stopped');
    const active = await createSession(projectId, 'paused', 'sandbox-active');
    const now = new Date('2026-11-28T14:00:00.000Z');

    const touched = await repository.touchActivePreviewSessionHeartbeat({ projectId, now });

    expect(touched).toEqual({
      id: active,
      status: 'paused',
      sandboxId: 'sandbox-active',
      revisionId: null,
    });
    expect((await readSession(active)).last_heartbeat_at).toEqual(now);
    expect((await readSession(oldStopped)).last_heartbeat_at).toBeNull();
    expect(await repository.findProjectHeadRevision(projectId)).toEqual({
      userId,
      headRevisionId: 'revision-9',
    });
  });

  test('TP23 a heartbeat for a project without an active session touches nothing', async () => {
    const projectId = await createProject();
    await createSession(projectId, 'stopped');

    expect(
      await repository.touchActivePreviewSessionHeartbeat({ projectId, now: new Date() })
    ).toBeNull();
    expect(await repository.findActivePreviewSessionForProject(projectId)).toBeNull();
  });

  test('TP23 the sweep lists only active sessions that have a sandbox', async () => {
    const withSandbox = await createProject();
    const withoutSandbox = await createProject();
    const stoppedProject = await createProject();
    const listed = await createSession(withSandbox, 'ready');
    const noSandbox = await createSession(withoutSandbox, 'creating', null);
    const stopped = await createSession(stoppedProject, 'stopped');

    const ids = (await repository.listSessionsWithSandbox(10_000)).map((row) => row.id);

    expect(ids).toContain(listed);
    expect(ids).not.toContain(noSandbox);
    expect(ids).not.toContain(stopped);
  });

  test('the sweep lists sessions being built or watched before long-paused ones', async () => {
    const pausedProject = await createProject();
    const readyProject = await createProject();
    const paused = await createSession(pausedProject, 'paused');
    const ready = await createSession(readyProject, 'ready');
    await pool.query(`update preview_session set updated_at = $2 where id = $1`, [
      paused,
      new Date('2020-01-01T00:00:00.000Z'),
    ]);

    const ids = (await repository.listSessionsWithSandbox(10_000)).map((row) => row.id);

    expect(ids.indexOf(ready)).toBeGreaterThanOrEqual(0);
    expect(ids.indexOf(ready)).toBeLessThan(ids.indexOf(paused));
  });
});
