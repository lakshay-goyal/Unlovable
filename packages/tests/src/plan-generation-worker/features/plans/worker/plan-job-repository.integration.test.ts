import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { PostgresPlanJobRepository } from 'plan-generation-worker/src/features/plans/worker/plan-job-repository.ts';

import * as schema from '@repo/database/schema';

import {
  GENERATED_PLAN,
  makePlanWorkerJob,
  QUERY_MEANING,
  VALID_QUERY_VALIDATION,
} from './__tests__/plan-job-test-fixtures';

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

describe.skipIf(!reachable)('PostgresPlanJobRepository', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const database = drizzle(pool, { schema });
  const repository = new PostgresPlanJobRepository(database);
  const userId = `plan-job-repo-user-${randomUUID()}`;

  beforeAll(async () => {
    await pool.query(`insert into "user" (id, name, email) values ($1, 'Plan Tester', $2)`, [
      userId,
      `${userId}@example.test`,
    ]);
  });

  afterAll(async () => {
    // prompt_plan rows cascade with the user.
    await pool.query(`delete from "user" where id = $1`, [userId]);
    await pool.end();
  });

  async function createPlan(status: string, workerId: string | null = null): Promise<string> {
    const planId = randomUUID();
    await pool.query(
      `insert into prompt_plan (id, job_id, user_id, prompt, tech_stack, mode, status, worker_id)
       values ($1, $2, $3, 'Build a todo app', 'reactjs', 'build', $4, $5)`,
      [planId, `job-${planId}`, userId, status, workerId]
    );
    return planId;
  }

  async function readPlan(planId: string) {
    const result = await pool.query(
      `select status, worker_id, error_message, generated_plan, query_validation, query_meaning,
              started_at, completed_at
         from prompt_plan where id = $1`,
      [planId]
    );
    return result.rows[0] as
      | {
          status: string;
          worker_id: string | null;
          error_message: string | null;
          generated_plan: unknown;
          query_validation: unknown;
          query_meaning: unknown;
          started_at: Date | null;
          completed_at: Date | null;
        }
      | undefined;
  }

  // TP11 (R7)
  test('TP11 a queued plan is claimed as started and becomes running for that worker', async () => {
    const planId = await createPlan('queued');

    const claim = await repository.markPlanAsRunningIfStillWaiting(
      makePlanWorkerJob({ planId, workerId: 'plan-1' })
    );

    expect(claim).toBe('started');
    const row = await readPlan(planId);
    expect(row?.status).toBe('running');
    expect(row?.worker_id).toBe('plan-1');
    expect(row?.started_at).not.toBeNull();
  });

  // TP11 (R3, R7)
  test('TP11 a completed or failed plan is reported as already finished and left untouched', async () => {
    for (const status of ['completed', 'failed']) {
      const planId = await createPlan(status, 'plan-0');

      const claim = await repository.markPlanAsRunningIfStillWaiting(
        makePlanWorkerJob({ planId, workerId: 'plan-1' })
      );

      expect(claim).toBe('already_finished');
      const row = await readPlan(planId);
      expect(row?.status).toBe(status);
      expect(row?.worker_id).toBe('plan-0');
    }
  });

  // TP11 (R2, E3)
  test('TP11 claiming a plan that does not exist reports missing', async () => {
    const claim = await repository.markPlanAsRunningIfStillWaiting(
      makePlanWorkerJob({ planId: randomUUID() })
    );

    expect(claim).toBe('missing');
  });

  // TP11 (R7)
  test('TP11 a running plan stores validation and meaning, then completes exactly once', async () => {
    const planId = await createPlan('running', 'plan-1');
    const job = makePlanWorkerJob({ planId, workerId: 'plan-1' });

    expect(await repository.saveQueryValidationWhileRunning(job, VALID_QUERY_VALIDATION)).toBe(
      true
    );
    expect(await repository.saveQueryMeaningWhileRunning(job, QUERY_MEANING)).toBe(true);
    expect(await repository.markPlanAsCompletedWhileRunning(job, GENERATED_PLAN)).toBe(true);
    expect(await repository.markPlanAsCompletedWhileRunning(job, GENERATED_PLAN)).toBe(false);

    const row = await readPlan(planId);
    expect(row?.status).toBe('completed');
    expect(row?.query_validation).toEqual(VALID_QUERY_VALIDATION);
    expect(row?.query_meaning).toEqual(QUERY_MEANING);
    expect(row?.generated_plan).toEqual(GENERATED_PLAN);
    expect(row?.completed_at).not.toBeNull();
  });

  // TP11 (R7, E7)
  test('TP11 a completed plan cannot be failed by a late failure write', async () => {
    const planId = await createPlan('completed', 'plan-1');

    const moved = await repository.markPlanAsFailedIfNotFinished({
      planId,
      message: 'late failure',
    });

    expect(moved).toBe(false);
    const row = await readPlan(planId);
    expect(row?.status).toBe('completed');
    expect(row?.error_message).toBeNull();
  });

  // TP11 (R7, E6)
  test('TP11 stage saves on a plan that is no longer running return false and change nothing', async () => {
    const planId = await createPlan('failed', 'plan-1');
    const job = makePlanWorkerJob({ planId, workerId: 'plan-1' });

    expect(await repository.saveQueryValidationWhileRunning(job, VALID_QUERY_VALIDATION)).toBe(
      false
    );
    expect(await repository.saveQueryMeaningWhileRunning(job, QUERY_MEANING)).toBe(false);
    expect(await repository.markPlanAsCompletedWhileRunning(job, GENERATED_PLAN)).toBe(false);

    const row = await readPlan(planId);
    expect(row?.status).toBe('failed');
    expect(row?.query_validation).toBeNull();
    expect(row?.generated_plan).toBeNull();
  });

  // TP11 (R7)
  test('TP11 queued, assigned and running plans can be failed with the message', async () => {
    for (const status of ['queued', 'assigned', 'running']) {
      const planId = await createPlan(status);

      const moved = await repository.markPlanAsFailedIfNotFinished({
        planId,
        message: 'stage failed',
      });

      expect(moved).toBe(true);
      const row = await readPlan(planId);
      expect(row?.status).toBe('failed');
      expect(row?.error_message).toBe('stage failed');
      expect(row?.completed_at).not.toBeNull();
    }
  });

  // TP15 (R7, E1) — the earlier attempt crashed with the row still running
  test('TP15 a replayed job on a still-running plan is claimed again by the new worker', async () => {
    const planId = await createPlan('running', 'plan-0');

    const claim = await repository.markPlanAsRunningIfStillWaiting(
      makePlanWorkerJob({ planId, workerId: 'plan-1' })
    );

    expect(claim).toBe('started');
    const row = await readPlan(planId);
    expect(row?.status).toBe('running');
    expect(row?.worker_id).toBe('plan-1');
  });
});
