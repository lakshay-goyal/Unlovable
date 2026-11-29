import { randomUUID } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

import { resolveDatabaseUrl } from '@repo/database/src/migration-utils.ts';

import { workspaceDirectory } from '../support/paths';

// Integration test: needs `docker compose up -d postgres`. Skips when Postgres is unreachable.
const migrationsFolder = path.join(workspaceDirectory('packages/database'), 'drizzle');
const adminUrl = resolveDatabaseUrl();

type JournalEntry = {
  idx: number;
  tag: string;
  when: number;
  version: string;
  breakpoints: boolean;
};

function readJournal(): { entries: JournalEntry[] } & Record<string, unknown> {
  return JSON.parse(readFileSync(path.join(migrationsFolder, 'meta/_journal.json'), 'utf8')) as {
    entries: JournalEntry[];
  } & Record<string, unknown>;
}

async function postgresIsReachable(): Promise<boolean> {
  const client = new pg.Client({ connectionString: adminUrl, connectionTimeoutMillis: 1_500 });
  try {
    await client.connect();
    await client.query('select 1');
    return true;
  } catch {
    return false;
  } finally {
    await client.end().catch(() => undefined);
  }
}

const reachable = await postgresIsReachable();
const createdDatabases: string[] = [];

async function createScratchDatabase(): Promise<string> {
  const name = `unlovable_migration_test_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  await admin.query(`CREATE DATABASE "${name}"`);
  await admin.end();
  createdDatabases.push(name);
  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  return url.toString();
}

async function runMigrations(databaseUrl: string, folder: string) {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  try {
    await migrate(drizzle(pool), { migrationsFolder: folder });
  } finally {
    await pool.end();
  }
}

/** Copy of the migrations folder whose journal stops at the given tag. */
function migrationsFolderUpTo(lastTag: string): string {
  const folder = mkdtempSync(path.join(tmpdir(), 'unlovable-migrations-'));
  cpSync(migrationsFolder, folder, { recursive: true });
  const journal = readJournal();
  const lastIndex = journal.entries.findIndex((entry) => entry.tag === lastTag);
  journal.entries = journal.entries.slice(0, lastIndex + 1);
  writeFileSync(path.join(folder, 'meta/_journal.json'), JSON.stringify(journal));
  return folder;
}

afterAll(async () => {
  if (!reachable) return;
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  for (const name of createdDatabases) {
    await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  }
  await admin.end();
});

describe('migration history', () => {
  // TP05 (R3) — runs without Postgres: the journal must list the two new migrations in order.
  test('TP05 journal lists 0008_snapshot_catchup then 0009_projects_and_revisions after 0007', () => {
    const tags = readJournal().entries.map((entry) => entry.tag);
    const index0007 = tags.indexOf('0007_artifact_s3_storage');

    expect(index0007).toBeGreaterThanOrEqual(0);
    expect(tags[index0007 + 1]).toBe('0008_snapshot_catchup');
    expect(tags[index0007 + 2]).toBe('0009_projects_and_revisions');
  });

  test('TP05 0008_snapshot_catchup is guarded so it is a no-op on existing objects', () => {
    const sql = readFileSync(path.join(migrationsFolder, '0008_snapshot_catchup.sql'), 'utf8');

    expect(sql.split('\n')[0]).toStartWith('-- Snapshot catch-up for 0004-0007');
    expect(sql).not.toMatch(/CREATE TABLE "code_generation"/);
    expect(sql).not.toMatch(/ADD COLUMN "/);
  });
});

describe.skipIf(!reachable)('migrations against Postgres', () => {
  let freshDatabaseUrl = '';

  beforeAll(async () => {
    freshDatabaseUrl = await createScratchDatabase();
  });

  // TP05 (R3, E2)
  test('TP05 every migration applies on a fresh database', async () => {
    await runMigrations(freshDatabaseUrl, migrationsFolder);

    const pool = new pg.Pool({ connectionString: freshDatabaseUrl });
    const result = await pool.query<{ table_name: string }>(
      `select table_name from information_schema.tables where table_schema = 'public'`
    );
    await pool.end();
    const tables = result.rows.map((row) => row.table_name);
    for (const table of ['project', 'thread', 'turn', 'revision', 'preview_session', 'llm_call']) {
      expect(tables).toContain(table);
    }
  });

  // TP05 (R3, E1)
  test('TP05 0008 and 0009 apply on a database already migrated to 0007', async () => {
    const databaseUrl = await createScratchDatabase();
    const folderUpTo0007 = migrationsFolderUpTo('0007_artifact_s3_storage');
    try {
      await runMigrations(databaseUrl, folderUpTo0007);
      await runMigrations(databaseUrl, migrationsFolder);
    } finally {
      rmSync(folderUpTo0007, { recursive: true, force: true });
    }

    const pool = new pg.Pool({ connectionString: databaseUrl });
    const columns = await pool.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_name = 'code_generation'`
    );
    await pool.end();
    expect(columns.rows.map((row) => row.column_name)).toEqual(
      expect.arrayContaining(['project_id', 'turn_id', 'artifact_s3_key'])
    );
  });

  // TP38 (R3, E1) — edge case from edge-case-finder: db:migrate runs the baseline step first.
  test('TP38 db:migrate (baseline then migrate) creates the project tables on a database at 0007', async () => {
    const databaseUrl = await createScratchDatabase();
    const folderUpTo0007 = migrationsFolderUpTo('0007_artifact_s3_storage');
    try {
      await runMigrations(databaseUrl, folderUpTo0007);
    } finally {
      rmSync(folderUpTo0007, { recursive: true, force: true });
    }

    const packageRoot = workspaceDirectory('packages/database');
    for (const script of ['src/baseline-migrations.ts', 'src/run-migrate.ts']) {
      const result = Bun.spawnSync({
        cmd: [process.execPath, 'run', script],
        cwd: packageRoot,
        env: { ...process.env, DATABASE_URL: databaseUrl },
        stdout: 'pipe',
        stderr: 'pipe',
      });
      expect(result.exitCode).toBe(0);
    }

    const pool = new pg.Pool({ connectionString: databaseUrl });
    const result = await pool.query<{ table_name: string }>(
      `select table_name from information_schema.tables where table_schema = 'public'`
    );
    await pool.end();
    expect(result.rows.map((row) => row.table_name)).toEqual(
      expect.arrayContaining([
        'project',
        'thread',
        'turn',
        'revision',
        'preview_session',
        'llm_call',
      ])
    );
  });

  // TP06 (R1, E13, E14)
  test('TP06 a second active turn or preview session for one project fails with 23505; a stopped session does not block', async () => {
    const pool = new pg.Pool({ connectionString: freshDatabaseUrl });
    const userId = randomUUID();
    const projectId = randomUUID();
    const threadId = randomUUID();

    async function errorCodeOf(query: Promise<unknown>): Promise<string | null> {
      try {
        await query;
        return null;
      } catch (error) {
        return (error as { code?: string }).code ?? 'unknown';
      }
    }

    try {
      await pool.query(
        `insert into "user" (id, name, email, email_verified, created_at, updated_at)
         values ($1, 'Test', $2, false, now(), now())`,
        [userId, `${userId}@example.com`]
      );
      await pool.query(
        `insert into project (id, user_id, name, tech_stack) values ($1, $2, 'P', 'reactjs')`,
        [projectId, userId]
      );
      await pool.query(`insert into thread (id, project_id) values ($1, $2)`, [
        threadId,
        projectId,
      ]);

      const insertTurn = (status: string) =>
        pool.query(
          `insert into turn (id, project_id, thread_id, user_id, kind, status, job_id, user_message)
           values ($1, $2, $3, $4, 'edit', $5, $6, 'change it')`,
          [randomUUID(), projectId, threadId, userId, status, randomUUID()]
        );

      expect(await errorCodeOf(insertTurn('queued'))).toBeNull();
      expect(await errorCodeOf(insertTurn('running'))).toBe('23505');
      expect(await errorCodeOf(insertTurn('completed'))).toBeNull();

      const insertPreview = (status: string) =>
        pool.query(
          `insert into preview_session (id, project_id, user_id, template_alias, status)
           values ($1, $2, $3, 'vite', $4)`,
          [randomUUID(), projectId, userId, status]
        );

      expect(await errorCodeOf(insertPreview('stopped'))).toBeNull();
      expect(await errorCodeOf(insertPreview('ready'))).toBeNull();
      expect(await errorCodeOf(insertPreview('paused'))).toBe('23505');
    } finally {
      await pool.end();
    }
  });
});
