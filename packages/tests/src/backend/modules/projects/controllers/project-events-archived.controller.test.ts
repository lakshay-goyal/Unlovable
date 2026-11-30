// Review 10 F2 (R3): an archived project counts as missing for the events route too.
// Review 10 F2 (R3): an archived project counts as missing for the events route too.
// Review 10 F2 (R3): an archived project counts as missing for the events route too.
// Review 10 F2 (R3): an archived project counts as missing for the events route too.
import { randomUUID } from 'node:crypto';

import { NotFoundError, UnauthorizedError } from 'backend/src/errors/api-error.ts';
import { errorHandler, notFoundHandler } from 'backend/src/http/error-handler.ts';
import { asyncHandler, validateRequest } from 'backend/src/middleware/index.ts';
import { ProjectReadService } from 'backend/src/modules/projects/services/project-read.service.ts';
import {
  ProjectEventsQuerySchema,
  ProjectIdParamsSchema,
} from 'backend/src/modules/projects/validators/projects.schema.ts';
import { afterAll, beforeAll, describe, expect, mock, test } from 'bun:test';
import { drizzle } from 'drizzle-orm/node-postgres';
import express, { type Request, Router } from 'express';
import pg from 'pg';

import * as schema from '@repo/database/schema';

import { InMemoryRevisionStore } from '../../../../project-revisions/testing';
import { InMemoryProjectReadRepository } from '../repositories/__tests__/in-memory-project-read-repository';

import type { Server } from 'node:http';

// The Postgres part needs `docker compose up -d postgres` and `db:migrate`; it skips when unreachable.
const databaseUrl =
  process.env.DATABASE_URL?.replace('@postgres:5432', '@localhost:5434') ??
  'postgresql://unlovable:unlovable@localhost:5434/unlovable';

async function postgresIsReachable(): Promise<boolean> {
  const client = new pg.Client({ connectionString: databaseUrl, connectionTimeoutMillis: 1_500 });
  try {
    await client.connect();
    return true;
  } catch {
    return false;
  } finally {
    await client.end().catch(() => undefined);
  }
}

const reachable = await postgresIsReachable();

/** Reads the signed-in user from a test header; no header means no session. */
async function readUserIdFromTestHeader(request: Request): Promise<string> {
  const userId = request.header('x-test-user-id');
  if (!userId) throw new UnauthorizedError('Please sign in to continue.');
  return userId;
}

describe('project read service readable-project guard', () => {
  test('an archived project of the owner is not found', async () => {
    const repository = new InMemoryProjectReadRepository();
    repository.projects.push({
      id: 'archived-project',
      userId: 'user-owner',
      name: 'Old',
      techStack: 'reactjs',
      headRevisionId: null,
      originPlanId: null,
      archivedAt: new Date('2026-11-27T09:00:00.000Z'),
      createdAt: new Date('2026-11-20T09:00:00.000Z'),
      updatedAt: new Date('2026-11-27T09:00:00.000Z'),
    });
    const service = new ProjectReadService({
      projectReadRepository: repository,
      revisionStore: new InMemoryRevisionStore(),
      getLanguageFromFilePath: () => 'text',
    });

    const error = await service
      .requireReadableProjectForUser({ userId: 'user-owner', projectId: 'archived-project' })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(NotFoundError);
    expect((error as Error).message).toBe('Project not found.');
  });
});

describe.skipIf(!reachable)('project events controller with its default owner check', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const database = drizzle(pool, { schema });
  const ownerId = randomUUID();
  const archivedProjectId = randomUUID();
  const liveProjectId = randomUUID();
  let server: Server;
  let baseUrl = '';
  let streamsOpened = 0;

  beforeAll(async () => {
    // The default owner check loads the shared client lazily; point it at the test database.
    await mock.module('@repo/database', () => ({ ...schema, db: database, pool }));
    const { createProjectEventsController } =
      await import('backend/src/modules/projects/controllers/project-events.controller.ts');

    await pool.query(
      `insert into "user" (id, name, email, email_verified, created_at, updated_at)
       values ($1, 'Archived test', $2, false, now(), now())`,
      [ownerId, `${ownerId}@example.com`]
    );
    await pool.query(
      `insert into project (id, user_id, name, tech_stack, archived_at)
       values ($1, $2, 'Archived', 'reactjs', now()), ($3, $2, 'Live', 'reactjs', null)`,
      [archivedProjectId, ownerId, liveProjectId]
    );

    const controller = createProjectEventsController({
      readUserId: readUserIdFromTestHeader,
      streamEvents: async ({ response }) => {
        streamsOpened += 1;
        response.status(200).setHeader('content-type', 'text/event-stream');
        response.end(': opened\n\n');
      },
    });
    const router = Router();
    router.get(
      '/api/projects/:projectId/events',
      validateRequest(ProjectIdParamsSchema, 'params'),
      validateRequest(ProjectEventsQuerySchema, 'query'),
      asyncHandler(controller)
    );
    const app = express();
    app.use(router);
    app.use(notFoundHandler);
    app.use(errorHandler);
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => resolve());
    });
    const address = server.address();
    baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
  });

  afterAll(async () => {
    server?.close();
    await pool.query(`delete from "user" where id = $1`, [ownerId]);
    await pool.end();
  });

  test('an archived project answers 404 Project not found and opens no stream', async () => {
    streamsOpened = 0;
    const response = await fetch(`${baseUrl}/api/projects/${archivedProjectId}/events`, {
      headers: { 'x-test-user-id': ownerId },
    });

    expect(response.status).toBe(404);
    expect(response.headers.get('content-type') ?? '').not.toContain('text/event-stream');
    expect(((await response.json()) as { message: string }).message).toBe('Project not found.');
    expect(streamsOpened).toBe(0);
  });

  test("the owner's live project still opens the stream", async () => {
    streamsOpened = 0;
    const response = await fetch(`${baseUrl}/api/projects/${liveProjectId}/events`, {
      headers: { 'x-test-user-id': ownerId },
    });
    await response.text();

    expect(response.status).toBe(200);
    expect(streamsOpened).toBe(1);
  });
});
