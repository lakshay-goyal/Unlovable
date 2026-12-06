import { randomUUID } from 'node:crypto';

import { PostgresProjectReadRepository } from 'backend/src/modules/projects/repositories/project-read.repository.ts';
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

describe.skipIf(!reachable)('postgres project read repository', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const database = drizzle(pool, { schema });
  const repository = new PostgresProjectReadRepository(database);
  const ownerId = randomUUID();
  const strangerId = randomUUID();
  const olderProjectId = randomUUID();
  const newerProjectId = randomUUID();
  const archivedProjectId = randomUUID();
  const strangerProjectId = randomUUID();
  const mainThreadId = randomUUID();
  const sideThreadId = randomUUID();
  const revisionOneId = randomUUID();
  const revisionTwoId = randomUUID();
  const turnIds = [randomUUID(), randomUUID(), randomUUID()] as const;
  const pagingProjectId = randomUUID();
  const pagingThreadId = randomUUID();
  const pagingTurnIds = [randomUUID(), randomUUID(), randomUUID()] as const;

  async function insertProject(
    id: string,
    userId: string,
    name: string,
    updatedAt: string,
    archivedAt: string | null = null
  ) {
    await pool.query(
      `insert into project (id, user_id, name, tech_stack, origin_plan_id, archived_at, created_at, updated_at)
       values ($1, $2, $3, 'reactjs', null, $4, '2026-11-28T09:00:00Z', $5)`,
      [id, userId, name, archivedAt, updatedAt]
    );
  }

  async function insertTurn(id: string, projectId: string, threadId: string, createdAt: string) {
    await pool.query(
      `insert into turn (id, project_id, thread_id, user_id, kind, status, job_id, user_message, created_at, updated_at)
       values ($1, $2, $3, $4, 'edit', 'completed', $5, 'change it', $6, $6)`,
      [id, projectId, threadId, ownerId, `job-${id}`, createdAt]
    );
  }

  async function insertRevision(id: string, number: number, parentId: string | null) {
    await pool.query(
      `insert into revision (id, project_id, number, parent_revision_id, turn_id, source, snapshot_key, manifest_key, sha256, bytes, file_count, created_at)
       values ($1, $2, $3, $4, null, 'create', 'snap', 'manifest', $5, 10, 1, $6)`,
      [id, olderProjectId, number, parentId, `sha-${number}`, `2026-11-28T09:0${number}:00Z`]
    );
  }

  beforeAll(async () => {
    for (const userId of [ownerId, strangerId]) {
      await pool.query(
        `insert into "user" (id, name, email, email_verified, created_at, updated_at)
         values ($1, 'Read test', $2, false, now(), now())`,
        [userId, `${userId}@example.com`]
      );
    }
    await insertProject(olderProjectId, ownerId, 'Older app', '2026-11-28T10:00:00Z');
    await insertProject(newerProjectId, ownerId, 'Newer app', '2026-11-28T11:00:00Z');
    await insertProject(
      archivedProjectId,
      ownerId,
      'Archived app',
      '2026-11-28T12:00:00Z',
      '2026-11-28T12:00:00Z'
    );
    await insertProject(strangerProjectId, strangerId, 'Stranger app', '2026-11-28T13:00:00Z');
    await insertProject(pagingProjectId, ownerId, 'Paging app', '2026-11-28T08:00:00Z');

    await pool.query(
      `insert into thread (id, project_id, created_at, updated_at) values
       ($1, $3, '2026-11-28T09:00:00Z', now()), ($2, $3, '2026-11-28T09:30:00Z', now()), ($4, $5, now(), now())`,
      [mainThreadId, sideThreadId, olderProjectId, pagingThreadId, pagingProjectId]
    );
    await insertRevision(revisionOneId, 1, null);
    await insertRevision(revisionTwoId, 2, revisionOneId);
    await pool.query(`update project set head_revision_id = $1 where id = $2`, [
      revisionTwoId,
      olderProjectId,
    ]);
    await pool.query(
      `insert into preview_session (id, project_id, user_id, revision_id, template_alias, status) values
       ($1, $3, $4, $5, 'unlovable-vite', 'stopped'), ($2, $3, $4, $5, 'unlovable-vite', 'ready')`,
      [randomUUID(), randomUUID(), olderProjectId, ownerId, revisionTwoId]
    );
    await insertTurn(turnIds[0], olderProjectId, mainThreadId, '2026-11-28T09:01:00Z');
    await insertTurn(turnIds[1], olderProjectId, sideThreadId, '2026-11-28T09:02:00Z');
    await insertTurn(turnIds[2], olderProjectId, mainThreadId, '2026-11-28T09:03:00Z');
    // Three turns inside one millisecond, 200 µs apart (TP29).
    await insertTurn(
      pagingTurnIds[0],
      pagingProjectId,
      pagingThreadId,
      '2026-11-28T09:00:00.123100Z'
    );
    await insertTurn(
      pagingTurnIds[1],
      pagingProjectId,
      pagingThreadId,
      '2026-11-28T09:00:00.123300Z'
    );
    await insertTurn(
      pagingTurnIds[2],
      pagingProjectId,
      pagingThreadId,
      '2026-11-28T09:00:00.123500Z'
    );
  });

  afterAll(async () => {
    await pool.query(`delete from "user" where id = any($1)`, [[ownerId, strangerId]]);
    await pool.end();
  });

  // TP20 (R1)
  test("TP20 projects list holds only the owner's non-archived projects, newest first, with head number and active preview status", async () => {
    const rows = await repository.listProjectsForUser(ownerId);

    expect(rows.map((row) => row.id)).toEqual([newerProjectId, olderProjectId, pagingProjectId]);
    expect(rows[1]).toEqual({
      id: olderProjectId,
      name: 'Older app',
      techStack: 'reactjs',
      headRevisionId: revisionTwoId,
      headRevisionNumber: 2,
      activePreviewStatus: 'ready',
      originPlanId: null,
      createdAt: new Date('2026-11-28T09:00:00Z'),
      updatedAt: new Date('2026-11-28T10:00:00Z'),
    });
    expect(rows[0]?.headRevisionNumber).toBeNull();
    expect(rows[0]?.activePreviewStatus).toBeNull();
  });

  test('TP20 finding a project checks the owner and hides archived projects', async () => {
    expect(
      (await repository.findProjectForUser({ userId: ownerId, projectId: olderProjectId }))?.id
    ).toBe(olderProjectId);
    expect(
      await repository.findProjectForUser({ userId: ownerId, projectId: strangerProjectId })
    ).toBeNull();
    expect(
      await repository.findProjectForUser({ userId: ownerId, projectId: archivedProjectId })
    ).toBeNull();
    expect(await repository.findDefaultThreadIdForProject(olderProjectId)).toBe(mainThreadId);
    expect((await repository.findActivePreviewSessionForProject(olderProjectId))?.status).toBe(
      'ready'
    );
  });

  // TP20 (R4)
  test('TP20 turns come back newest first, limited, filtered by thread and before', async () => {
    const ids = async (input: { threadId: string | null; limit: number; before: Date | null }) =>
      (
        await repository.listTurnsForProject({
          projectId: olderProjectId,
          beforeTurnId: null,
          ...input,
        })
      ).map((row) => row.id);

    expect(await ids({ threadId: null, limit: 50, before: null })).toEqual([
      turnIds[2],
      turnIds[1],
      turnIds[0],
    ]);
    expect(await ids({ threadId: null, limit: 1, before: null })).toEqual([turnIds[2]]);
    expect(await ids({ threadId: mainThreadId, limit: 50, before: null })).toEqual([
      turnIds[2],
      turnIds[0],
    ]);
    expect(
      await ids({ threadId: null, limit: 50, before: new Date('2026-11-28T09:03:00Z') })
    ).toEqual([turnIds[1], turnIds[0]]);
  });

  // TP20 (R5)
  test('TP20 revisions come back newest number first, limited, and are found only in their project', async () => {
    const all = await repository.listRevisionsForProject({ projectId: olderProjectId, limit: 50 });
    const newest = await repository.listRevisionsForProject({
      projectId: olderProjectId,
      limit: 1,
    });

    expect(all.map((row) => row.number)).toEqual([2, 1]);
    expect(newest.map((row) => row.id)).toEqual([revisionTwoId]);
    expect(all[0]).toEqual({
      id: revisionTwoId,
      projectId: olderProjectId,
      number: 2,
      parentRevisionId: revisionOneId,
      turnId: null,
      source: 'create',
      fileCount: 1,
      bytes: 10,
      sha256: 'sha-2',
      buildStatus: 'unknown',
      createdAt: new Date('2026-11-28T09:02:00Z'),
    });
    expect(
      await repository.findRevisionInProject({
        projectId: newerProjectId,
        revisionId: revisionTwoId,
      })
    ).toBeNull();
  });

  // TP29 (R4) — edge-case-finder
  test('TP29 paging with beforeTurnId = the oldest returned turn returns every turn exactly once, even within one millisecond', async () => {
    const seen: string[] = [];
    let beforeTurnId: string | null = null;
    for (let page = 0; page < 5; page += 1) {
      const rows = await repository.listTurnsForProject({
        projectId: pagingProjectId,
        threadId: null,
        limit: 1,
        before: null,
        beforeTurnId,
      });
      if (rows.length === 0) break;
      seen.push(...rows.map((row) => row.id));
      beforeTurnId = rows.at(-1)!.id;
    }

    // Microsecond order is kept, though the three turns share one millisecond.
    expect(seen).toEqual([pagingTurnIds[2], pagingTurnIds[1], pagingTurnIds[0]]);
  });

  test('a beforeTurnId from another project returns no turns', async () => {
    const rows = await repository.listTurnsForProject({
      projectId: pagingProjectId,
      threadId: null,
      limit: 50,
      before: null,
      beforeTurnId: turnIds[2],
    });

    expect(rows).toEqual([]);
  });
});
