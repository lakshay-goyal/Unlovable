import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { PostgresCreateJobRepository } from 'code-generation-worker/src/features/code-generation/create/create-job-repository.ts';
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

describe.skipIf(!reachable)('PostgresCreateJobRepository', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const database = drizzle(pool, { schema });
  const repository = new PostgresCreateJobRepository(database);
  const userId = randomUUID();
  const planId = randomUUID();

  async function createCodeGeneration(status: string): Promise<string> {
    const codeGenerationId = randomUUID();
    await pool.query(
      `insert into code_generation (id, plan_id, user_id, status) values ($1, $2, $3, $4)`,
      [codeGenerationId, planId, userId, status]
    );
    return codeGenerationId;
  }

  async function readRow(codeGenerationId: string) {
    const result = await pool.query(
      `select status, worker_id, error_message, artifact_xml, files, actions, sandbox_status,
              sandbox_error_message, started_at, completed_at
         from code_generation where id = $1`,
      [codeGenerationId]
    );
    return result.rows[0] as {
      status: string;
      worker_id: string | null;
      error_message: string | null;
      artifact_xml: string | null;
      files: unknown;
      actions: unknown;
      sandbox_status: string | null;
      sandbox_error_message: string | null;
      started_at: Date | null;
      completed_at: Date | null;
    };
  }

  beforeAll(async () => {
    await pool.query(
      `insert into "user" (id, name, email, email_verified, created_at, updated_at)
       values ($1, 'Create job test', $2, false, now(), now())`,
      [userId, `${userId}@example.com`]
    );
    await pool.query(
      `insert into prompt_plan (id, user_id, prompt, tech_stack, mode) values ($1, $2, 'Pets', 'reactjs', 'build')`,
      [planId, userId]
    );
  });

  afterAll(async () => {
    await pool.query(`delete from "user" where id = $1`, [userId]);
    await pool.end();
  });

  // TP23 (R6, R11, R13)
  test('TP23 a queued row moves to running and then completed without any code columns written', async () => {
    const codeGenerationId = await createCodeGeneration('queued');

    expect(
      await repository.markCodeGenerationAsRunning({ codeGenerationId, workerName: 'codegen-1' })
    ).toBe(true);
    const running = await readRow(codeGenerationId);
    expect(running.status).toBe('running');
    expect(running.worker_id).toBe('codegen-1');
    expect(running.started_at).not.toBeNull();

    expect(await repository.markCodeGenerationAsCompleted(codeGenerationId)).toBe(true);
    const completed = await readRow(codeGenerationId);
    expect(completed.status).toBe('completed');
    expect(completed.error_message).toBeNull();
    expect(completed.completed_at).not.toBeNull();
    expect(completed.artifact_xml).toBeNull();
    expect(completed.files).toBeNull();
    expect(completed.actions).toBeNull();
  });

  test('TP23 a failed row cannot be completed and a completed row cannot be failed', async () => {
    const failedId = await createCodeGeneration('failed');
    const completedId = await createCodeGeneration('completed');

    expect(await repository.markCodeGenerationAsCompleted(failedId)).toBe(false);
    expect((await readRow(failedId)).status).toBe('failed');
    expect(
      await repository.markCodeGenerationAsFailed({
        codeGenerationId: completedId,
        message: 'late',
      })
    ).toBe(false);
    expect((await readRow(completedId)).status).toBe('completed');
    expect(
      await repository.markCodeGenerationAsRunning({
        codeGenerationId: completedId,
        workerName: 'w',
      })
    ).toBe(false);
  });

  test('TP23 an assigned row can fail with its message, and the sandbox can be marked unsupported in any status', async () => {
    const assignedId = await createCodeGeneration('assigned');

    expect(
      await repository.markCodeGenerationAsFailed({ codeGenerationId: assignedId, message: 'boom' })
    ).toBe(true);
    await repository.markCodeGenerationSandboxAsUnsupported({
      codeGenerationId: assignedId,
      message: 'Preview is only available for React and Next.js projects.',
    });
    const row = await readRow(assignedId);
    expect(row.status).toBe('failed');
    expect(row.error_message).toBe('boom');
    expect(row.sandbox_status).toBe('unsupported');
    expect(row.sandbox_error_message).toBe(
      'Preview is only available for React and Next.js projects.'
    );
  });
});
