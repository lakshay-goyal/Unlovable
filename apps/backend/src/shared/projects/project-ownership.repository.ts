import { and, eq, isNull } from 'drizzle-orm';

import { project } from '@repo/database/schema';

import { NotFoundError } from '../../errors/api-error';

import type {
  Database,
  ProjectRecord,
} from '@repo/shared-types/backend/shared/projects/project-ownership.repository';

export type { ProjectRecord } from '@repo/shared-types/backend/shared/projects/project-ownership.repository';

/** The shared client, loaded on first use so importing this module needs no DATABASE_URL. */
async function defaultDatabase(): Promise<Database> {
  return (await import('@repo/database')).db;
}

/**
 * The project when it belongs to the user and is not archived, otherwise null (missing, archived
 * and foreign look the same).
 */
export async function findProjectOwnedByUser(
  input: { userId: string; projectId: string },
  database?: Database
): Promise<ProjectRecord | null> {
  const [row] = await (database ?? (await defaultDatabase()))
    .select()
    .from(project)
    .where(
      and(
        eq(project.id, input.projectId),
        eq(project.userId, input.userId),
        isNull(project.archivedAt)
      )
    )
    .limit(1);

  return row ?? null;
}

/** Same lookup; another user's, an archived or a missing project throws NotFoundError (404). */
export async function requireProjectOwnedByUser(
  input: { userId: string; projectId: string },
  database?: Database
): Promise<ProjectRecord> {
  const found = await findProjectOwnedByUser(input, database);

  if (!found) {
    throw new NotFoundError('Project not found.');
  }

  return found;
}
