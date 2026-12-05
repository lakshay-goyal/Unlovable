import { randomUUID } from 'node:crypto';

import { ConflictError } from 'backend/src/errors/api-error.ts';
import { PostgresGenerationStartRepository } from 'backend/src/modules/plans/repositories/generation-start.repository.ts';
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

describe.skipIf(!reachable)('PostgresGenerationStartRepository', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const database = drizzle(pool, { schema });
  const repository = new PostgresGenerationStartRepository(database);
  const userId = randomUUID();

  async function insertPlan(): Promise<string> {
    const planId = randomUUID();
    await pool.query(
      `insert into prompt_plan (id, user_id, prompt, tech_stack, mode, status)
       values ($1, $2, 'Build a todo app', 'reactjs', 'plan', 'completed')`,
      [planId, userId]
    );
    return planId;
  }

  function startInput(planId: string) {
    return {
      userId,
      planId,
      projectName: 'Todo app',
      techStack: 'reactjs',
      prompt: 'Build a todo app',
      codeGenerationId: randomUUID(),
      turnId: randomUUID(),
      jobId: randomUUID(),
    };
  }

  async function countRows(table: string, column: string, value: string): Promise<number> {
    const result = await pool.query<{ count: string }>(
      `select count(*)::text as count from ${table} where ${column} = $1`,
      [value]
    );
    return Number(result.rows[0]!.count);
  }

  beforeAll(async () => {
    await pool.query(
      `insert into "user" (id, name, email, email_verified, created_at, updated_at)
       values ($1, 'Generation start test', $2, false, now(), now())`,
      [userId, `${userId}@example.com`]
    );
  });

  afterAll(async () => {
    await pool.query(`delete from "user" where id = $1`, [userId]);
    await pool.end();
  });

  // TP21 (R3)
  test('TP21 a second create while the first turn is active rolls back with the in-progress conflict', async () => {
    // Arrange
    const planId = await insertPlan();
    const first = await repository.createProjectThreadTurnAndCodeGeneration(startInput(planId));
    const secondInput = startInput(planId);

    // Act
    const second = repository.createProjectThreadTurnAndCodeGeneration(secondInput);

    // Assert
    await expect(second).rejects.toBeInstanceOf(ConflictError);
    await expect(
      repository.createProjectThreadTurnAndCodeGeneration(startInput(planId))
    ).rejects.toThrow('A generation for this project is already in progress.');
    expect(await countRows('project', 'origin_plan_id', planId)).toBe(1);
    expect(await countRows('code_generation', 'plan_id', planId)).toBe(1);
    expect(await countRows('code_generation', 'id', secondInput.codeGenerationId)).toBe(0);
    expect(await countRows('turn', 'project_id', first.project.id)).toBe(1);
  });

  // TP21 (R10)
  test('TP21 the backfill claim links only an unlinked row and a lost claim keeps no new project', async () => {
    // Arrange
    const planId = await insertPlan();
    const codeGenerationId = randomUUID();
    await pool.query(
      `insert into code_generation (id, plan_id, user_id, status, artifact_xml)
       values ($1, $2, $3, 'completed', '<boltArtifact/>')`,
      [codeGenerationId, planId, userId]
    );
    const backfillInput = () => ({
      userId,
      codeGenerationId,
      planId,
      projectName: 'Todo app',
      techStack: 'reactjs',
      prompt: 'Build a todo app',
      turnId: randomUUID(),
      jobId: randomUUID(),
    });

    // Act
    const won = await repository.createBackfillProjectAndClaimCodeGeneration(backfillInput());
    const lost = await repository.createBackfillProjectAndClaimCodeGeneration(backfillInput());

    // Assert
    expect(won.status).toBe('claimed');
    expect(lost).toEqual({ status: 'already_linked', projectId: won.projectId });
    expect(await countRows('project', 'origin_plan_id', planId)).toBe(1);
    expect(await countRows('turn', 'code_generation_id', codeGenerationId)).toBe(1);
    const linked = await pool.query<{ project_id: string | null }>(
      `select project_id from code_generation where id = $1`,
      [codeGenerationId]
    );
    expect(linked.rows[0]!.project_id).toBe(won.projectId);
  });

  test('a failed backfill archives its headless project and unlinks the row so a later claim wins', async () => {
    // Arrange
    const planId = await insertPlan();
    const codeGenerationId = randomUUID();
    await pool.query(
      `insert into code_generation (id, plan_id, user_id, status, artifact_xml)
       values ($1, $2, $3, 'completed', '<boltArtifact/>')`,
      [codeGenerationId, planId, userId]
    );
    const backfillInput = () => ({
      userId,
      codeGenerationId,
      planId,
      projectName: 'Todo app',
      techStack: 'reactjs',
      prompt: 'Build a todo app',
      turnId: randomUUID(),
      jobId: randomUUID(),
    });
    const first = await repository.createBackfillProjectAndClaimCodeGeneration(backfillInput());
    if (first.status !== 'claimed') throw new Error('expected the first backfill to claim the row');

    // Act
    await repository.failBackfillTurn({
      turnId: first.turnId,
      message: 'S3 PutObject failed.',
      projectId: first.projectId,
      codeGenerationId,
    });
    const second = await repository.createBackfillProjectAndClaimCodeGeneration(backfillInput());

    // Assert
    const failedProject = await pool.query<{ archived_at: Date | null }>(
      `select archived_at from project where id = $1`,
      [first.projectId]
    );
    expect(failedProject.rows[0]!.archived_at).not.toBeNull();
    const failedTurn = await pool.query<{ status: string }>(
      `select status from turn where id = $1`,
      [first.turnId]
    );
    expect(failedTurn.rows[0]!.status).toBe('failed');
    expect(second.status).toBe('claimed');
    const linked = await pool.query<{ project_id: string | null }>(
      `select project_id from code_generation where id = $1`,
      [codeGenerationId]
    );
    expect(linked.rows[0]!.project_id).toBe(second.projectId);
  });

  // TP23 (R3, E2) — edge case from edge-case-finder
  test('TP23 two parallel first-time creates for one plan keep one project and one generation', async () => {
    // Arrange
    const planId = await insertPlan();

    // Act
    const results = await Promise.allSettled([
      repository.createProjectThreadTurnAndCodeGeneration(startInput(planId)),
      repository.createProjectThreadTurnAndCodeGeneration(startInput(planId)),
    ]);

    // Assert
    const fulfilled = results.filter((result) => result.status === 'fulfilled');
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === 'rejected'
    );
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]!.reason).toBeInstanceOf(ConflictError);
    expect(await countRows('project', 'origin_plan_id', planId)).toBe(1);
    expect(await countRows('code_generation', 'plan_id', planId)).toBe(1);
  });
});
