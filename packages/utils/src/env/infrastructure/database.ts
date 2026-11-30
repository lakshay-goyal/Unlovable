import type { Environment } from '@repo/utils/env/secrets/types';

/** Call after the application's dotenv files have been loaded. */
export function readDatabaseConfiguration(environment: Environment = process.env) {
  const connectionString = environment.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is required to initialize @repo/database.');
  }
  return { connectionString, cachePool: environment.NODE_ENV !== 'production' };
}

export function readMigrationDatabaseUrl(environment: Environment = process.env) {
  return (
    environment.DATABASE_URL?.trim() || 'postgresql://unlovable:unlovable@localhost:5434/unlovable'
  );
}
