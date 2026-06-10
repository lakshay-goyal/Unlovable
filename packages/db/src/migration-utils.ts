import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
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

  if (raw.includes('@postgres:5432')) {
    return raw.replace('@postgres:5432', '@localhost:5434');
  }

  return raw;
}

export function readMigrationHashes(migrationsFolder = './drizzle') {
  const journalPath = path.join(migrationsFolder, 'meta/_journal.json');
  const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as {
    entries: Array<{ tag: string }>;
  };

  return journal.entries.map((entry) => {
    const sql = readFileSync(path.join(migrationsFolder, `${entry.tag}.sql`), 'utf8');
    const hash = createHash('sha256').update(sql).digest('hex');

    return {
      tag: entry.tag,
      hash,
    };
  });
}
