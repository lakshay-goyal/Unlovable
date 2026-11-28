import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import * as schema from '@repo/db/schema';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';

import {
  ActiveTurnAlreadyExistsError,
  PostgresProjectTurnsRepository,
} from 'backend/src/modules/projects/repositories/project-turns.repository.ts';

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

describe.skipIf(!reachable)('PostgresProjectTurnsRepository', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const database = drizzle(pool, { schema });
  const repository = new PostgresProjectTurnsRepository(database as never);
  const ownerId = randomUUID();
  const projectId = randomUUID();
  const archivedProjectId = randomUUID();
  const otherProjectId = randomUUID();
  const oldThreadId = randomUUID();
  const newThreadId = randomUUID();
  const revisionId = randomUUID();

  beforeAll(async () => {
    await pool.query(
      `insert into "user" (id, name, email, email_verified, created_at, updated_at)
       values ($1, 'Turns test', $2, false, now(), now())`,
      [ownerId, `${ownerId}@example.com`]
    );
    await pool.query(
      `insert into project (id, user_id, name, tech_stack, head_revision_id, archived_at) values
       ($1, $4, 'P', 'reactjs', $5, null),
       ($2, $4, 'Archived', 'reactjs', null, now()),
       ($3, $4, 'Other', 'nextjs', null, null)`,
      [projectId, archivedProjectId, otherProjectId, ownerId, revisionId]
    );
    await pool.query(
      `insert into thread (id, project_id, created_at) values
       ($1, $3, now() - interval '1 day'), ($2, $3, now())`,
      [oldThreadId, newThreadId, projectId]
    );
    await pool.query(
      `insert into revision (id, project_id, number, source, snapshot_key, manifest_key, sha256, bytes, file_count)
       values ($1, $2, 1, 'create', 's', 'm', $3, 10, 1)`,
      [revisionId, projectId, 'a'.repeat(64)]
    );
  });

  afterAll(async () => {
    await pool.query(`delete from "user" where id = $1`, [ownerId]);
    await pool.end();
  });

  function editInput(jobId = randomUUID()) {
    return {
      projectId,
      threadId: oldThreadId,
      userId: ownerId,
      baseRevisionId: revisionId,
      userMessage: 'Make it blue',
      jobId,
    };
  }

  // TP15 (R13)
  test('TP15 reads: owned project, archived hidden, oldest thread, revision scoped to its project', async () => {
    expect(await repository.findOwnedProjectForTurns({ userId: ownerId, projectId })).toEqual({
      id: projectId,
      userId: ownerId,
      techStack: 'reactjs',
      headRevisionId: revisionId,
      name: 'P',
    });
    expect(
      await repository.findOwnedProjectForTurns({ userId: ownerId, projectId: archivedProjectId })
    ).toBeNull();
    expect(
      await repository.findOwnedProjectForTurns({ userId: randomUUID(), projectId })
    ).toBeNull();
    expect(await repository.findDefaultThreadForProject(projectId)).toEqual({
      id: oldThreadId,
      projectId,
    });
    expect(
      await repository.findThreadInProject({ projectId: otherProjectId, threadId: newThreadId })
    ).toBeNull();
    expect((await repository.findRevisionInProject({ projectId, revisionId }))?.number).toBe(1);
    expect(
      await repository.findRevisionInProject({ projectId: otherProjectId, revisionId })
    ).toBeNull();
  });

  // TP15 (R4, E2)
  test('TP15 a second active turn is refused with ActiveTurnAlreadyExistsError and a queued turn cannot be completed', async () => {
    const queued = await repository.insertQueuedEditTurn(editInput());
    expect(queued.status).toBe('queued');
    expect(queued.kind).toBe('edit');

    const duplicate = await repository
      .insertQueuedEditTurn(editInput())
      .catch((error: unknown) => error);
    expect(duplicate).toBeInstanceOf(ActiveTurnAlreadyExistsError);

    const revertWhileQueued = await repository
      .insertRunningRevertTurn({ ...editInput(), userMessage: 'Revert to revision #1' })
      .catch((error: unknown) => error);
    expect(revertWhileQueued).toBeInstanceOf(ActiveTurnAlreadyExistsError);

    expect(
      await repository.markTurnAsCompleted({
        turnId: queued.id,
        resultRevisionId: revisionId,
        assistantSummary: 'Done.',
      })
    ).toBeNull();

    const failed = await repository.markTurnAsFailed({
      turnId: queued.id,
      reason: 'internal_error',
      message: 'Code generation queue is unavailable.',
    });
    expect(failed?.status).toBe('failed');
    expect(failed?.failureReason).toBe('internal_error');
    expect(failed?.completedAt).toBeInstanceOf(Date);
  });

  // TP15 (R8, R11)
  test('TP15 a running revert turn completes once and a finished turn never moves backwards', async () => {
    const running = await repository.insertRunningRevertTurn({
      ...editInput(),
      userMessage: 'Revert to revision #1',
    });
    expect(running.kind).toBe('revert');
    expect(running.status).toBe('running');
    expect(running.startedAt).toBeInstanceOf(Date);

    const completed = await repository.markTurnAsCompleted({
      turnId: running.id,
      resultRevisionId: revisionId,
      assistantSummary: 'Reverted to revision #1.',
    });
    expect(completed?.status).toBe('completed');
    expect(completed?.resultRevisionId).toBe(revisionId);

    expect(
      await repository.markTurnAsFailed({
        turnId: running.id,
        reason: 'conflict',
        message: 'late write',
      })
    ).toBeNull();
  });
});
