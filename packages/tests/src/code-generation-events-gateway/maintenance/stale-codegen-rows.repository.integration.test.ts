import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { PostgresStaleCodegenRowsRepository } from 'code-generation-events-gateway/src/maintenance/stale-codegen-rows.repository.ts';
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
const MESSAGE = 'This request took too long and was stopped. Please try again.';

describe.skipIf(!reachable)('PostgresStaleCodegenRowsRepository', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const database = drizzle(pool, { schema });
  const repository = new PostgresStaleCodegenRowsRepository(database);
  const userId = randomUUID();
  const planId = randomUUID();
  const now = Date.now();
  const minutesAgo = (minutes: number) => new Date(now - minutes * 60_000);
  const cutoff45 = minutesAgo(45);
  const cutoff20 = minutesAgo(20);

  async function createProjectWithThread(): Promise<{ projectId: string; threadId: string }> {
    const projectId = randomUUID();
    const threadId = randomUUID();
    await pool.query(
      `insert into project (id, user_id, name, tech_stack) values ($1, $2, 'P', 'reactjs')`,
      [projectId, userId]
    );
    await pool.query(`insert into thread (id, project_id) values ($1, $2)`, [threadId, projectId]);
    return { projectId, threadId };
  }

  async function insertTurn(input: {
    status: string;
    startedAt: Date | null;
    createdAt: Date;
    codeGenerationId?: string | null;
  }): Promise<{ turnId: string; projectId: string }> {
    const { projectId, threadId } = await createProjectWithThread();
    const turnId = randomUUID();
    await pool.query(
      `insert into turn (id, project_id, thread_id, user_id, kind, status, job_id, user_message,
         code_generation_id, started_at, created_at)
       values ($1, $2, $3, $4, 'create', $5, $6, 'build it', $7, $8, $9)`,
      [
        turnId,
        projectId,
        threadId,
        userId,
        input.status,
        `job-${turnId}`,
        input.codeGenerationId ?? null,
        input.startedAt,
        input.createdAt,
      ]
    );
    return { turnId, projectId };
  }

  async function insertCodeGeneration(input: {
    status: string;
    updatedAt: Date;
    turnId?: string | null;
  }): Promise<string> {
    const id = randomUUID();
    await pool.query(
      `insert into code_generation (id, job_id, plan_id, user_id, status, turn_id, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [id, `job-${id}`, planId, userId, input.status, input.turnId ?? null, input.updatedAt]
    );
    return id;
  }

  async function insertPreviewSession(input: { status: string; updatedAt: Date }): Promise<string> {
    const { projectId } = await createProjectWithThread();
    const id = randomUUID();
    await pool.query(
      `insert into preview_session (id, project_id, user_id, revision_id, template_alias, status, updated_at)
       values ($1, $2, $3, 'revision-1', 'unlovable-vite', $4, $5)`,
      [id, projectId, userId, input.status, input.updatedAt]
    );
    return id;
  }

  async function rowOf(table: string, id: string) {
    const result = await pool.query(`select * from ${table} where id = $1`, [id]);
    return result.rows[0] as Record<string, unknown>;
  }

  beforeAll(async () => {
    await pool.query(
      `insert into "user" (id, name, email, email_verified, created_at, updated_at)
       values ($1, 'Reaper test', $2, false, now(), now())`,
      [userId, `${userId}@example.com`]
    );
    await pool.query(
      `insert into prompt_plan (id, user_id, prompt, tech_stack, mode, status)
       values ($1, $2, 'p', 'reactjs', 'build', 'completed')`,
      [planId, userId]
    );
  });

  afterAll(async () => {
    await pool.query(`delete from "user" where id = $1`, [userId]);
    await pool.end();
  });

  // TP05 (R6, R10)
  test('TP05 failStaleTurns moves only running turns started before the cutoff and queued turns created before it', async () => {
    const runningOld = await insertTurn({
      status: 'running',
      startedAt: minutesAgo(46),
      createdAt: minutesAgo(50),
    });
    const runningFresh = await insertTurn({
      status: 'running',
      startedAt: minutesAgo(44),
      createdAt: minutesAgo(50),
    });
    const queuedOld = await insertTurn({
      status: 'queued',
      startedAt: null,
      createdAt: minutesAgo(46),
    });
    const completedOld = await insertTurn({
      status: 'completed',
      startedAt: minutesAgo(90),
      createdAt: minutesAgo(90),
    });

    const moved = await repository.failStaleTurns({
      startedBefore: cutoff45,
      queuedBefore: cutoff45,
      message: MESSAGE,
    });

    const movedIds = moved.map((row) => row.turnId);
    expect(movedIds).toContain(runningOld.turnId);
    expect(movedIds).toContain(queuedOld.turnId);
    expect(movedIds).not.toContain(runningFresh.turnId);
    expect(movedIds).not.toContain(completedOld.turnId);
    expect(moved.find((row) => row.turnId === runningOld.turnId)).toEqual({
      turnId: runningOld.turnId,
      projectId: runningOld.projectId,
      codeGenerationId: null,
    });
    expect(await rowOf('turn', runningOld.turnId)).toMatchObject({
      status: 'failed',
      failure_reason: 'stale_job',
      error_message: MESSAGE,
    });
    expect((await rowOf('turn', runningOld.turnId)).completed_at).not.toBeNull();
    expect((await rowOf('turn', runningFresh.turnId)).status).toBe('running');
    expect((await rowOf('turn', completedOld.turnId)).status).toBe('completed');

    const secondPass = await repository.failStaleTurns({
      startedBefore: cutoff45,
      queuedBefore: cutoff45,
      message: MESSAGE,
    });
    expect(secondPass.map((row) => row.turnId)).not.toContain(runningOld.turnId);
  });

  test('TP05 failCodeGenerationIfActive moves an active row once and never a completed one', async () => {
    const activeId = await insertCodeGeneration({ status: 'assigned', updatedAt: minutesAgo(1) });
    const completedId = await insertCodeGeneration({
      status: 'completed',
      updatedAt: minutesAgo(1),
    });

    expect(
      await repository.failCodeGenerationIfActive({ codeGenerationId: activeId, message: MESSAGE })
    ).toEqual({ codeGenerationId: activeId, jobId: `job-${activeId}`, planId });
    expect(
      await repository.failCodeGenerationIfActive({ codeGenerationId: activeId, message: MESSAGE })
    ).toBeNull();
    expect(
      await repository.failCodeGenerationIfActive({
        codeGenerationId: completedId,
        message: MESSAGE,
      })
    ).toBeNull();
    expect(await rowOf('code_generation', activeId)).toMatchObject({
      status: 'failed',
      error_message: MESSAGE,
    });
    expect((await rowOf('code_generation', completedId)).status).toBe('completed');
  });

  test('TP05 failStaleLegacyCodeGenerations skips rows with a turn, fresh rows and finished rows', async () => {
    const staleLegacy = await insertCodeGeneration({
      status: 'running',
      updatedAt: minutesAgo(46),
    });
    const freshLegacy = await insertCodeGeneration({
      status: 'running',
      updatedAt: minutesAgo(44),
    });
    const staleWithTurn = await insertCodeGeneration({
      status: 'running',
      updatedAt: minutesAgo(46),
      turnId: randomUUID(),
    });
    const staleCompleted = await insertCodeGeneration({
      status: 'completed',
      updatedAt: minutesAgo(90),
    });

    const moved = await repository.failStaleLegacyCodeGenerations({
      updatedBefore: cutoff45,
      message: MESSAGE,
    });

    const movedIds = moved.map((row) => row.codeGenerationId);
    expect(movedIds).toContain(staleLegacy);
    expect(movedIds).not.toContain(freshLegacy);
    expect(movedIds).not.toContain(staleWithTurn);
    expect(movedIds).not.toContain(staleCompleted);
    expect((await rowOf('code_generation', staleLegacy)).status).toBe('failed');
    expect((await rowOf('code_generation', staleWithTurn)).status).toBe('running');
  });

  test('TP05 failStalePreviewCreations moves only sessions creating since before the cutoff', async () => {
    const staleCreating = await insertPreviewSession({
      status: 'creating',
      updatedAt: minutesAgo(21),
    });
    const freshCreating = await insertPreviewSession({
      status: 'creating',
      updatedAt: minutesAgo(19),
    });
    const staleReady = await insertPreviewSession({ status: 'ready', updatedAt: minutesAgo(90) });

    const moved = await repository.failStalePreviewCreations({
      updatedBefore: cutoff20,
      message: 'stale preview',
    });

    const movedIds = moved.map((row) => row.sessionId);
    expect(movedIds).toContain(staleCreating);
    expect(movedIds).not.toContain(freshCreating);
    expect(movedIds).not.toContain(staleReady);
    expect(moved.find((row) => row.sessionId === staleCreating)?.revisionId).toBe('revision-1');
    expect(await rowOf('preview_session', staleCreating)).toMatchObject({
      status: 'failed',
      error_message: 'stale preview',
    });
    expect((await rowOf('preview_session', staleCreating)).ended_at).not.toBeNull();
    expect((await rowOf('preview_session', staleReady)).status).toBe('ready');
  });
});
