import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { config } from 'dotenv';

config({ path: '../../.env', quiet: true });
config({ path: '../../apps/docker/env/.env.Backend', quiet: true });
config({ path: '.env', override: true, quiet: true });

export function resolveDatabaseUrl() {
  const raw = process.env.DATABASE_URL?.trim();

  if (!raw) {
    return 'postgresql://unlovable:unlovable@localhost:5434/unlovable';
  }

  // On the host (local dev) the compose Postgres is published on localhost:5434,
  // while the baked-in URL targets the in-network `postgres:5432`. Only rewrite
  // when NOT running inside a container — otherwise the in-container migration
  // would wrongly dial localhost:5434 and fail with ECONNREFUSED.
  if (raw.includes('@postgres:5432') && !existsSync('/.dockerenv')) {
    return raw.replace('@postgres:5432', '@localhost:5434');
  }

  return raw;
}

export function readMigrationHashes(migrationsFolder = './drizzle') {
  const journalPath = path.join(migrationsFolder, 'meta/_journal.json');
  const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as {
    entries: Array<{ tag: string; when: number }>;
  };

  return journal.entries.map((entry) => {
    const sql = readFileSync(path.join(migrationsFolder, `${entry.tag}.sql`), 'utf8');
    const hash = createHash('sha256').update(sql).digest('hex');

    return {
      tag: entry.tag,
      hash,
      // drizzle's migrator compares the journal "when" with the newest created_at, so a
      // baselined row must carry its own "when" or every later migration would be skipped.
      createdAt: entry.when,
    };
  });
}
