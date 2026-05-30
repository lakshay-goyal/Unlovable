import { integer, pgTable, timestamp, varchar } from "drizzle-orm/pg-core";

export const counters = pgTable("counters", {
  id: varchar("id", { length: 64 }).primaryKey(),
  value: integer("value").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type Counter = typeof counters.$inferSelect;
export type NewCounter = typeof counters.$inferInsert;
