// Reads and writes preview_session rows for the project preview API (spec 12).
// The preview service calls it; the Preview Manager worker (spec 08) owns every other write.
import type { db } from '@repo/db';
import { previewSession } from '@repo/db/schema';
import type { PreviewSessionStatus } from '@repo/types';
import { and, eq, inArray } from 'drizzle-orm';

export type PreviewSessionRow = {
  id: string;
  projectId: string;
  revisionId: string | null;
  status: PreviewSessionStatus;
  previewUrl: string | null;
  lastHeartbeatAt: Date | null;
  readyAt: Date | null;
  pausedAt: Date | null;
  errorMessage: string | null;
};

export interface ProjectPreviewRepository {
  findActivePreviewSession(projectId: string): Promise<PreviewSessionRow | null>;
  recordPreviewHeartbeat(input: {
    projectId: string;
    now: Date;
  }): Promise<PreviewSessionRow | null>;
}

type Database = Pick<typeof db, 'select' | 'update'>;

/** A session counts as "active" while it is being built, running, or paused. */
const ACTIVE_PREVIEW_STATUSES: PreviewSessionStatus[] = ['creating', 'ready', 'paused'];

/** The explicit column list both queries return. */
const previewSessionColumns = {
  id: previewSession.id,
  projectId: previewSession.projectId,
  revisionId: previewSession.revisionId,
  status: previewSession.status,
  previewUrl: previewSession.previewUrl,
  lastHeartbeatAt: previewSession.lastHeartbeatAt,
  readyAt: previewSession.readyAt,
  pausedAt: previewSession.pausedAt,
  errorMessage: previewSession.errorMessage,
};

/** The shared client, loaded on first use so importing this module needs no DATABASE_URL. */
async function defaultDatabase(): Promise<Database> {
  return (await import('@repo/db')).db;
}

export class PostgresProjectPreviewRepository implements ProjectPreviewRepository {
  constructor(private readonly database?: Database) {}

  async findActivePreviewSession(projectId: string): Promise<PreviewSessionRow | null> {
    const database = this.database ?? (await defaultDatabase());
    const [row] = await database
      .select(previewSessionColumns)
      .from(previewSession)
      .where(isActiveSessionOfProject(projectId))
      .limit(1);

    return row ?? null;
  }

  /** One conditional UPDATE … RETURNING: stopped and failed sessions are never touched. */
  async recordPreviewHeartbeat(input: {
    projectId: string;
    now: Date;
  }): Promise<PreviewSessionRow | null> {
    const database = this.database ?? (await defaultDatabase());
    const [row] = await database
      .update(previewSession)
      .set({ lastHeartbeatAt: input.now, updatedAt: input.now })
      .where(isActiveSessionOfProject(input.projectId))
      .returning(previewSessionColumns);

    return row ?? null;
  }
}

function isActiveSessionOfProject(projectId: string) {
  return and(
    eq(previewSession.projectId, projectId),
    inArray(previewSession.status, ACTIVE_PREVIEW_STATUSES)
  );
}

export const projectPreviewRepository: ProjectPreviewRepository =
  new PostgresProjectPreviewRepository();
