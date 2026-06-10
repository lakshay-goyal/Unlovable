import { config } from 'dotenv';
import { defineConfig } from 'drizzle-kit';

import { resolveDatabaseUrl } from './src/migration-utils';

config({ path: '../../.env', quiet: true });
config({ path: '../../apps/docker/env/.env.Backend', quiet: true });
config({ path: '.env', override: true, quiet: true });

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema.ts',
  out: './drizzle',
  dbCredentials: {
    url: resolveDatabaseUrl(),
  },
  strict: true,
  verbose: true,
});
