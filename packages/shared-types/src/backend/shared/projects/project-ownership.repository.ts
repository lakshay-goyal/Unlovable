import type { db } from '@repo/database';
import type { project } from '@repo/database/schema';

export type ProjectRecord = typeof project.$inferSelect;
export type Database = Pick<typeof db, 'select'>;
