import type { db } from '@repo/db';
import { codeGeneration, turn } from '@repo/db/schema';
import { and, count, eq, inArray, isNull } from 'drizzle-orm';
import type { ActiveGenerationsRepository } from '@repo/types/backend/modules/limits/repositories/active-generations.repository';

type Database = Pick<typeof db, 'select'>;

const ACTIVE_TURN_STATUSES = ['queued', 'running'] as const;
const ACTIVE_LEGACY_CODE_GENERATION_STATUSES = ['queued', 'assigned', 'running'];

/** The shared client, loaded on first use so importing this module needs no DATABASE_URL. */
async function defaultDatabase(): Promise<Database> {
  return (await import('@repo/db')).db;
}

export class PostgresActiveGenerationsRepository implements ActiveGenerationsRepository {
  constructor(private readonly database?: Database) {}

  /** Active turns plus legacy code_generation rows that have no turn (a row with a turn is counted through it). */
  async countActiveGenerationsForUser(userId: string): Promise<number> {
    const database = this.database ?? (await defaultDatabase());

    // Uses turn_user_status_idx.
    const [activeTurns] = await database
      .select({ count: count() })
      .from(turn)
      .where(and(eq(turn.userId, userId), inArray(turn.status, [...ACTIVE_TURN_STATUSES])));

    // Uses code_generation_user_created_idx.
    const [activeLegacyGenerations] = await database
      .select({ count: count() })
      .from(codeGeneration)
      .where(
        and(
          eq(codeGeneration.userId, userId),
          isNull(codeGeneration.turnId),
          inArray(codeGeneration.status, ACTIVE_LEGACY_CODE_GENERATION_STATUSES)
        )
      );

    return Number(activeTurns?.count ?? 0) + Number(activeLegacyGenerations?.count ?? 0);
  }
}
