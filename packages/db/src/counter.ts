import { eq, sql } from "drizzle-orm";

import { db } from "./client";
import { counters } from "./schema";

export const TEST_COUNTER_ID = "web-counter";

export async function getCounterValue(id = TEST_COUNTER_ID) {
  const [counter] = await db
    .insert(counters)
    .values({ id, value: 0 })
    .onConflictDoNothing()
    .returning();

  if (counter) {
    return counter.value;
  }

  const [existingCounter] = await db
    .select({ value: counters.value })
    .from(counters)
    .where(eq(counters.id, id))
    .limit(1);

  return existingCounter?.value ?? 0;
}

export async function setCounterValue(value: number, id = TEST_COUNTER_ID) {
  const [counter] = await db
    .insert(counters)
    .values({ id, value })
    .onConflictDoUpdate({
      target: counters.id,
      set: {
        value,
        updatedAt: new Date(),
      },
    })
    .returning({ value: counters.value });

  return counter?.value ?? value;
}

export async function incrementCounter(delta: number, id = TEST_COUNTER_ID) {
  const [counter] = await db
    .insert(counters)
    .values({ id, value: delta })
    .onConflictDoUpdate({
      target: counters.id,
      set: {
        value: sql`${counters.value} + ${delta}`,
        updatedAt: new Date(),
      },
    })
    .returning({ value: counters.value });

  return counter?.value ?? delta;
}
