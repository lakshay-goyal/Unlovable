import { randomUUID } from 'node:crypto';

import { NotFoundError } from 'backend/src/errors/api-error.ts';
import {
  findProjectOwnedByUser,
  requireProjectOwnedByUser,
} from 'backend/src/shared/projects/project-ownership.repository.ts';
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

describe.skipIf(!reachable)('project ownership', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const database = drizzle(pool, { schema });
  const ownerId = randomUUID();
  const strangerId = randomUUID();
  const projectId = randomUUID();

  beforeAll(async () => {
    for (const userId of [ownerId, strangerId]) {
      await pool.query(
        `insert into "user" (id, name, email, email_verified, created_at, updated_at)
         values ($1, 'Owner test', $2, false, now(), now())`,
        [userId, `${userId}@example.com`]
      );
    }
    await pool.query(
      `insert into project (id, user_id, name, tech_stack) values ($1, $2, 'P', 'reactjs')`,
      [projectId, ownerId]
    );
  });

  afterAll(async () => {
    await pool.query(`delete from "user" where id = any($1)`, [[ownerId, strangerId]]);
    await pool.end();
  });

  // TP33 (R13, E10)
  test('TP33 the owner gets the project', async () => {
    const found = await requireProjectOwnedByUser({ userId: ownerId, projectId }, database);

    expect(found.id).toBe(projectId);
    expect(found.userId).toBe(ownerId);
  });

  test("TP33 another user's project is not found", async () => {
    expect(await findProjectOwnedByUser({ userId: strangerId, projectId }, database)).toBeNull();
    const error = await requireProjectOwnedByUser(
      { userId: strangerId, projectId },
      database
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(NotFoundError);
    expect((error as Error).message).toBe('Project not found.');
  });

  test('TP33 a missing project is not found', async () => {
    await expect(
      requireProjectOwnedByUser({ userId: ownerId, projectId: randomUUID() }, database)
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  test('an archived project of the owner is not found', async () => {
    const archivedProjectId = randomUUID();
    await pool.query(
      `insert into project (id, user_id, name, tech_stack, archived_at)
       values ($1, $2, 'Archived', 'reactjs', now())`,
      [archivedProjectId, ownerId]
    );

    expect(
      await findProjectOwnedByUser({ userId: ownerId, projectId: archivedProjectId }, database)
    ).toBeNull();
    await expect(
      requireProjectOwnedByUser({ userId: ownerId, projectId: archivedProjectId }, database)
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});
