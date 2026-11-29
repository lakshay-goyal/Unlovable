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

describe.skipIf(!reachable)('PostgresTurnRepository', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const database = drizzle(pool, { schema });
  const repository = new PostgresTurnRepository(database);
  const userId = randomUUID();
  const threadId = randomUUID();
  const projectIds: string[] = [];

  async function createProject(): Promise<string> {
    const projectId = randomUUID();
    projectIds.push(projectId);
    await pool.query(
      `insert into project (id, user_id, name, tech_stack) values ($1, $2, 'P', 'reactjs')`,
      [projectId, userId]
    );
    return projectId;
  }

  function repairInput(projectId: string, repairAttempt = 1) {
    return {
      projectId,
      threadId,
      userId,
      parentTurnId: 'turn-0',
      baseRevisionId: 'rev-1',
      repairAttempt,
      errorText: 'Module not found',
    };
  }

  beforeAll(async () => {
    await pool.query(
      `insert into "user" (id, name, email, email_verified, created_at, updated_at)
       values ($1, 'Turn test', $2, false, now(), now())`,
      [userId, `${userId}@example.com`]
    );
    const projectId = await createProject();
    await pool.query(`insert into thread (id, project_id) values ($1, $2)`, [threadId, projectId]);
  });

  afterAll(async () => {
    await pool.query(`delete from "user" where id = $1`, [userId]);
    await pool.end();
  });

  // TP26 (R9)
  test('TP26 queued moves to running once; completing requires running', async () => {
    const created = await repository.createRepairTurn(repairInput(projectIds[0]!));
    const completion = {
      turnId: created!.id,
      resultRevisionId: null,
      assistantSummary: 'Fixed it',
      turnXmlKey: null,
    };

    expect(created?.status).toBe('queued');
    expect(created?.kind).toBe('repair');
    expect(created?.userMessage).toBe('Automatic repair: the preview failed to start.');
    expect(await repository.markTurnAsCompleted(completion)).toBe(false);
    expect(await repository.markTurnAsRunningIfStillQueued(created!.id)).toBe('started');
    expect(await repository.markTurnAsRunningIfStillQueued(created!.id)).toBe('already_running');
    expect(await repository.markTurnAsCompleted(completion)).toBe(true);
    expect(await repository.markTurnAsCompleted(completion)).toBe(false);
    // TP47: a completed turn cannot be failed afterwards.
    expect(
      await repository.markTurnAsFailed({
        turnId: created!.id,
        reason: 'internal_error',
        message: 'x',
      })
    ).toBe(false);
    expect((await repository.findTurnById(created!.id))?.status).toBe('completed');
  });

  test('TP26 a repair turn returns null while another turn of the project is active', async () => {
    const projectId = await createProject();
    const first = await repository.createRepairTurn(repairInput(projectId));

    expect(first).not.toBeNull();
    expect(await repository.createRepairTurn(repairInput(projectId, 2))).toBeNull();

    await repository.markTurnAsFailed({
      turnId: first!.id,
      reason: 'internal_error',
      message: 'x',
    });
    expect(await repository.createRepairTurn(repairInput(projectId, 2))).not.toBeNull();
  });

  // TP47 (R9)
  test('TP47 an unknown turn is missing; a failed turn is already_finished', async () => {
    const projectId = await createProject();
    const created = await repository.createRepairTurn(repairInput(projectId));

    expect(await repository.markTurnAsRunningIfStillQueued(randomUUID())).toBe('missing');
    expect(await repository.findTurnById(randomUUID())).toBeNull();
    await repository.markTurnAsFailed({ turnId: created!.id, reason: 'stale_job', message: 'old' });
    expect(await repository.markTurnAsRunningIfStillQueued(created!.id)).toBe('already_finished');
  });
});
