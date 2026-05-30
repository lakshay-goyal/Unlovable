import { sql } from "drizzle-orm";

import { getCounterValue } from "./counter";
import { db, pool } from "./client";

await db.execute(sql`select 1`);
const value = await getCounterValue();

console.log(`Database connected. web-counter=${value}`);

await pool.end();
