import type { db } from '@repo/database';

export interface ActiveGenerationsRepository {
  countActiveGenerationsForUser(userId: string): Promise<number>;
}
export type Database = Pick<typeof db, 'select'>;
