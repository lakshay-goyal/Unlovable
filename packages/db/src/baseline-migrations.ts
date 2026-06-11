import pg from 'pg';

import { readMigrationHashes, resolveDatabaseUrl } from './migration-utils';

async function shouldBaselineMigration(pool: pg.Pool, tag: string): Promise<boolean> {
  if (tag === '0007_artifact_s3_storage') {
    const result = await pool.query<{ exists: boolean }>(
      `SELECT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'code_generation'
          AND column_name = 'artifact_s3_key'
      ) AS exists`
    );

    return result.rows[0]?.exists ?? false;
  }

  return true;
}

async function main() {
  const pool = new pg.Pool({ connectionString: resolveDatabaseUrl() });

  try {
    const userTableResult = await pool.query<{ exists: boolean }>(
      `SELECT to_regclass('public.user') IS NOT NULL AS exists`
    );
    const hasUserTable = userTableResult.rows[0]?.exists ?? false;

    if (!hasUserTable) {
      console.info('No existing schema detected. Skipping migration baseline.');
      return;
    }

    await pool.query('CREATE SCHEMA IF NOT EXISTS drizzle');
    await pool.query(`
      CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (
        id SERIAL PRIMARY KEY,
        hash text NOT NULL,
        created_at bigint
      )
    `);

    const appliedHashes = new Set(
      (
        await pool.query<{ hash: string }>('SELECT hash FROM drizzle.__drizzle_migrations')
      ).rows.map((row) => row.hash)
    );

    const migrations = readMigrationHashes();
    let inserted = 0;

    for (const migration of migrations) {
      if (appliedHashes.has(migration.hash)) {
        continue;
      }

      const shouldBaseline = await shouldBaselineMigration(pool, migration.tag);

      if (!shouldBaseline) {
        continue;
      }

      await pool.query(
        'INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ($1, $2)',
        [migration.hash, Date.now()]
      );
      inserted += 1;
      console.info(`Baselined ${migration.tag}`);
    }

    if (inserted === 0) {
      console.info('Migration baseline already up to date.');
      return;
    }

    console.info(`Baselined ${inserted} migration(s).`);
  } finally {
    await pool.end();
  }
}

void main().catch((error) => {
  console.error('Baseline failed:', error);
  process.exit(1);
});
