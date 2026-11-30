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

export const pool =
  globalForDb.__unlovableDbPool ??
  new pg.Pool({
    connectionString,
  });

if (cachePool) {
  globalForDb.__unlovableDbPool = pool;
}

export const db = drizzle(pool, { schema });
