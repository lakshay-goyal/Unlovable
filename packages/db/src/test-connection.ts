import { sql } from 'drizzle-orm';

import { db, pool } from './client';

await db.execute(sql`select 1`);

await pool.end();
