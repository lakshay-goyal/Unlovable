import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import * as schema from '@repo/db/schema';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';

import { PostgresCodeGenerationsRepository } from 'backend/src/modules/plans/repositories/code-generations.repository.ts';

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

describe.skipIf(!reachable)('PostgresCodeGenerationsRepository', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const database = drizzle(pool, { schema });
  const repository = new PostgresCodeGenerationsRepository(database as never);
  const userId = randomUUID();
  const planId = randomUUID();

  async function insertCodeGeneration(input: {
    createdAt: string;
    artifactXml?: string | null;
    filesSql?: string;
    artifactS3Key?: string | null;
    projectId?: string | null;
  }): Promise<string> {
    const id = randomUUID();
    await pool.query(
      `insert into code_generation (id, plan_id, user_id, status, artifact_xml, artifact_s3_key, project_id, files, created_at)
       values ($1, $2, $3, 'completed', $4, $5, $6, ${input.filesSql ?? 'null'}, $7)`,
      [
        id,
        planId,
        userId,
        input.artifactXml ?? null,
        input.artifactS3Key ?? null,
        input.projectId ?? null,
        input.createdAt,
      ]
    );
    return id;
  }

  beforeAll(async () => {
    await pool.query(
      `insert into "user" (id, name, email, email_verified, created_at, updated_at)
       values ($1, 'History test', $2, false, now(), now())`,
      [userId, `${userId}@example.com`]
    );
    await pool.query(
      `insert into prompt_plan (id, user_id, prompt, tech_stack, mode, status)
       values ($1, $2, 'Build a todo app', 'reactjs', 'plan', 'completed')`,
      [planId, userId]
    );
  });

  afterAll(async () => {
    await pool.query(`delete from "user" where id = $1`, [userId]);
    await pool.end();
  });

  // TP20 (R14, E15)
  test('TP20 the history list returns booleans for XML and files, never the bodies, newest first', async () => {
    // Arrange
    const withBodies = await insertCodeGeneration({
      createdAt: '2026-11-28T10:00:00.000Z',
      artifactXml: '<boltArtifact>large body</boltArtifact>',
      filesSql: `'[{"path":"src/App.tsx","content":"x"}]'::jsonb`,
      artifactS3Key: 'artifacts/cg.xml',
    });
    const withoutBodies = await insertCodeGeneration({
      createdAt: '2026-11-28T11:00:00.000Z',
      filesSql: `'[]'::jsonb`,
      projectId: 'project-1',
    });

    // Act
    const rows = await repository.listCodeGenerationHistoryForUser(userId);

    // Assert
    const relevant = rows.filter((row) => [withBodies, withoutBodies].includes(row.id));
    expect(relevant.map((row) => row.id)).toEqual([withoutBodies, withBodies]);
    for (const row of relevant) {
      expect(Object.keys(row).sort()).toEqual(
        [
          'artifactS3Key',
          'hasArtifactXml',
          'hasFiles',
          'id',
          'planId',
          'projectId',
          'status',
        ].sort()
      );
    }
    expect(relevant[0]).toMatchObject({
      projectId: 'project-1',
      hasArtifactXml: false,
      hasFiles: false,
    });
    expect(relevant[1]).toMatchObject({
      artifactS3Key: 'artifacts/cg.xml',
      hasArtifactXml: true,
      hasFiles: true,
    });
  });

  // TP27 (R14) — edge case from edge-case-finder
  test('TP27 rows whose files jsonb is an object or null give hasFiles false instead of failing the query', async () => {
    // Arrange
    const objectFiles = await insertCodeGeneration({
      createdAt: '2026-11-28T12:00:00.000Z',
      filesSql: `'{}'::jsonb`,
    });
    const nullFiles = await insertCodeGeneration({
      createdAt: '2026-11-28T12:30:00.000Z',
      filesSql: `'null'::jsonb`,
    });

    // Act
    const rows = await repository.listCodeGenerationHistoryForUser(userId);

    // Assert
    const hasFilesById = new Map(rows.map((row) => [row.id, row.hasFiles]));
    expect(hasFilesById.get(objectFiles)).toBe(false);
    expect(hasFilesById.get(nullFiles)).toBe(false);
  });
});
