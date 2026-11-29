import type { db } from '@repo/db';

export interface ActiveGenerationsRepository {
  countActiveGenerationsForUser(userId: string): Promise<number>;
}
export type Database = Pick<typeof db, 'select'>;
