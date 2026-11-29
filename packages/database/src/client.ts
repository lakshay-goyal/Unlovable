import { config } from 'dotenv';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';

import * as schema from './schema';

config({ path: '../../.env', quiet: true });
config({ path: '.env', override: true, quiet: true });

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error('DATABASE_URL is required to initialize @repo/database.');
}

const globalForDb = globalThis as typeof globalThis & {
  __unlovableDbPool?: pg.Pool;
};

export const pool =
  globalForDb.__unlovableDbPool ??
  new pg.Pool({
    connectionString,
  });

if (process.env.NODE_ENV !== 'production') {
  globalForDb.__unlovableDbPool = pool;
}

export const db = drizzle(pool, { schema });
