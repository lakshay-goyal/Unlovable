import { setCounterValue, TEST_COUNTER_ID } from "./counter";
import { pool } from "./client";

const value = await setCounterValue(0, TEST_COUNTER_ID);

console.log(`Seeded ${TEST_COUNTER_ID}=${value}`);

await pool.end();
