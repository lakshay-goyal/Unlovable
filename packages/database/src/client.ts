import { config } from 'dotenv';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';

import { readDatabaseConfiguration } from '@repo/utils/env/infrastructure/database';

import * as schema from './schema';

config({ path: '../../.env', quiet: true });
config({ path: '.env', override: true, quiet: true });

const { connectionString, cachePool } = readDatabaseConfiguration();

const globalForDb = globalThis as typeof globalThis & {
  __unlovableDbPool?: pg.Pool;
};

/**
 * A pool without an 'error' listener crashes the process when an idle client loses its
 * connection (Postgres restart, network blip). The pool drops that client by itself, so
 * logging is enough. Registered once, when the pool is created.
 */
function createPool(): pg.Pool {
  const createdPool = new pg.Pool({ connectionString });
  createdPool.on('error', (error) => {
    console.error(
      JSON.stringify({
        scope: 'database',
        stage: 'database.pool.idle_client_error',
        timestamp: new Date().toISOString(),
        error: error.message,
      })
    );
  });
  return createdPool;
}

export const pool = globalForDb.__unlovableDbPool ?? createPool();

if (cachePool) {
  globalForDb.__unlovableDbPool = pool;
}

export const db = drizzle(pool, { schema });
