import type { db } from '@repo/db';
import type { project } from '@repo/db/schema';

export type ProjectRecord = typeof project.$inferSelect;
export type Database = Pick<typeof db, 'select'>;
