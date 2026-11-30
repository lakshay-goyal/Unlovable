// Regression test for review 03 finding F1: two workers commit the same turn at once.
// Regression test for review 03 finding F1: two workers commit the same turn at once.
// Regression test for review 03 finding F1: two workers commit the same turn at once.
// Regression test for review 03 finding F1: two workers commit the same turn at once.
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import pg from 'pg';

import type { NewRevisionValues } from '@repo/shared-types/project-revisions/repository/revision-repository';

// Integration test: needs `docker compose up -d postgres` and `db:migrate`. Skips when Postgres is unreachable.
const databaseUrl =
  process.env.DATABASE_URL?.replace('@postgres:5432', '@localhost:5434') ??
  'postgresql://unlovable:unlovable@localhost:5434/unlovable';

// @repo/database reads DATABASE_URL when it is first imported, so point it at the reachable database first.
process.env.DATABASE_URL = databaseUrl;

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

describe.skipIf(!reachable)('same-turn race against Postgres (review F1)', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 4 });
  const userId = randomUUID();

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

  async function createCompletedTurn(projectId: string, threadId: string): Promise<string> {
    const turnId = randomUUID();
    await pool.query(
      `insert into turn (id, project_id, thread_id, user_id, kind, status, job_id, user_message)
       values ($1, $2, $3, $4, 'edit', 'completed', $5, 'change it')`,
      [turnId, projectId, threadId, userId, randomUUID()]
    );
    return turnId;
  }

  function revisionValues(input: {
    projectId: string;
    turnId: string;
    parentRevisionId: string | null;
  }): NewRevisionValues {
    const id = randomUUID();
    return {
      id,
      projectId: input.projectId,
      parentRevisionId: input.parentRevisionId,
      turnId: input.turnId,
      source: input.parentRevisionId ? 'edit' : 'create',
      snapshotKey: `projects/${input.projectId}/revisions/${id}/snapshot.xml.gz`,
      manifestKey: `projects/${input.projectId}/revisions/${id}/manifest.json`,
      patchKey: input.parentRevisionId
        ? `projects/${input.projectId}/revisions/${id}/patch.diff`
        : null,
      sha256: 'a'.repeat(64),
      bytes: 10,
      fileCount: 1,
    };
  }

  async function readProjectHead(projectId: string): Promise<string | null> {
    const result = await pool.query<{ head_revision_id: string | null }>(
      `select head_revision_id from project where id = $1`,
      [projectId]
    );
    return result.rows[0]?.head_revision_id ?? null;
  }

  async function createRepository() {
    const schema = await import('@repo/database/schema');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    const { PostgresRevisionRepository } =
      await import('@repo/project-revisions/src/repository/revision-repository.ts');
    return new PostgresRevisionRepository(drizzle(pool, { schema }));
  }

  beforeAll(async () => {
    await pool.query(
      `insert into "user" (id, name, email, email_verified, created_at, updated_at)
       values ($1, 'Revision race test', $2, false, now(), now())`,
      [userId, `${userId}@example.com`]
    );
  });

  afterAll(async () => {
    await pool.query(`delete from "user" where id = $1`, [userId]);
    await pool.end();
  });

  for (const scenario of ['first revision', 'edit on an existing HEAD'] as const) {
    test(`two concurrent commits of one turn (${scenario}) give one insert and one already-committed with the same id`, async () => {
      const repository = await createRepository();
      const { projectId, threadId } = await createProjectWithThread();
      let parentRevisionId: string | null = null;
      if (scenario === 'edit on an existing HEAD') {
        const root = await repository.insertRevisionAndMoveProjectHead(
          revisionValues({
            projectId,
            turnId: await createCompletedTurn(projectId, threadId),
            parentRevisionId: null,
          })
        );
        parentRevisionId = root.revision.id;
      }
      const turnId = await createCompletedTurn(projectId, threadId);

      // Both workers read the same HEAD and send it as the parent.
      const results = await Promise.allSettled([
        repository.insertRevisionAndMoveProjectHead(
          revisionValues({ projectId, turnId, parentRevisionId })
        ),
        repository.insertRevisionAndMoveProjectHead(
          revisionValues({ projectId, turnId, parentRevisionId })
        ),
      ]);

      const rejected = results.filter((result) => result.status === 'rejected');
      expect(rejected.map((result) => String(result.reason))).toEqual([]);
      const outcomes = results.map(
        (result) =>
          (result as PromiseFulfilledResult<{ status: string; revision: { id: string } }>).value
      );
      expect(outcomes.map((outcome) => outcome.status).sort()).toEqual([
        'inserted',
        'turn_already_committed',
      ]);
      expect(outcomes[0]!.revision.id).toBe(outcomes[1]!.revision.id);
      expect(await readProjectHead(projectId)).toBe(outcomes[0]!.revision.id);
    });
  }
});
