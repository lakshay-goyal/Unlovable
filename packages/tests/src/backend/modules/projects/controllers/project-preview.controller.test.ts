import { NotFoundError, UnauthorizedError } from 'backend/src/errors/api-error.ts';
import { errorHandler, notFoundHandler } from 'backend/src/http/error-handler.ts';
import { asyncHandler, validateRequest } from 'backend/src/middleware/index.ts';
import { createProjectPreviewControllers } from 'backend/src/modules/projects/controllers/project-preview.controller.ts';
import { ProjectPreviewService } from 'backend/src/modules/projects/services/project-preview.service.ts';
import { ProjectIdParamsSchema } from 'backend/src/modules/projects/validators/projects.schema.ts';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import express, { type Request, Router } from 'express';

import { FakeClock, InMemoryJobQueueProducer } from '../../../../durable-job-runtime/testing';

import type { PreviewJobPayload, PreviewSessionStatus } from '@repo/shared-types';
import type {
  PreviewSessionRow,
  ProjectPreviewRepository,
} from '@repo/shared-types/backend/modules/projects/repositories/project-preview.repository';
import type {
  EnqueueJobInput,
  EnqueueJobResult,
  JobQueueProducer,
} from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';
import type { Server } from 'node:http';

const ownerId = 'user-owner';
const readyProjectId = '6f1c1c1e-1d2b-4a4e-9a51-3c7d1a2b3c4d';
const pausedProjectId = '7a2d2d2f-2e3c-4b5f-8b62-4d8e2b3c4d5e';
const headRevisionId = '0b7e8f9a-2c3d-4e5f-8a9b-1c2d3e4f5a6b';
const strangerProjectId = '9c4f4f41-4a5e-4d71-8d84-6fa04d5e6f70';
const noCodeProjectId = 'a1b2c3d4-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const brokenQueueProjectId = 'b2c3d4e5-6f7a-4b8c-9d0e-1f2a3b4c5d6e';
const heartbeatIntervalMs = 30_000;
const activeStatuses: PreviewSessionStatus[] = ['creating', 'ready', 'paused'];

function sessionRow(projectId: string, status: PreviewSessionStatus): PreviewSessionRow {
  return {
    id: `session-${projectId}`,
    projectId,
    revisionId: headRevisionId,
    status,
    previewUrl: 'https://5173-sandbox.e2b.app',
    lastHeartbeatAt: null,
    readyAt: new Date('2026-11-28T09:00:00.000Z'),
    pausedAt: null,
    errorMessage: null,
  };
}

class InMemoryProjectPreviewRepository implements ProjectPreviewRepository {
  constructor(private readonly rows: PreviewSessionRow[]) {}

  async findActivePreviewSession(projectId: string): Promise<PreviewSessionRow | null> {
    return (
      this.rows.find((row) => row.projectId === projectId && activeStatuses.includes(row.status)) ??
      null
    );
  }

  async recordPreviewHeartbeat(input: {
    projectId: string;
    now: Date;
  }): Promise<PreviewSessionRow | null> {
    const active = await this.findActivePreviewSession(input.projectId);
    if (!active) return null;
    active.lastHeartbeatAt = input.now;
    return { ...active };
  }
}

/** Redis is down for one project's jobs; every other project queues normally. */
class PartlyUnavailableJobQueue implements JobQueueProducer<PreviewJobPayload> {
  private readonly working = new InMemoryJobQueueProducer<PreviewJobPayload>();

  async enqueueJob(input: EnqueueJobInput<PreviewJobPayload>): Promise<EnqueueJobResult> {
    if (input.payload.projectId === brokenQueueProjectId) {
      throw new Error('connect ECONNREFUSED 127.0.0.1:6379');
    }
    return this.working.enqueueJob(input);
  }
}

/** Reads the signed-in user from a test header; no header means no session. */
async function readUserIdFromTestHeader(request: Request): Promise<string> {
  const userId = request.header('x-test-user-id');
  if (!userId) throw new UnauthorizedError('Please sign in to continue.');
  return userId;
}

let server: Server;
let baseUrl = '';

beforeAll(async () => {
  const service = new ProjectPreviewService({
    repository: new InMemoryProjectPreviewRepository([
      sessionRow(readyProjectId, 'ready'),
      sessionRow(pausedProjectId, 'paused'),
    ]),
    previewJobQueue: new PartlyUnavailableJobQueue(),
    findOwnedProject: async ({ userId, projectId }) => {
      if (userId !== ownerId || projectId === strangerProjectId) {
        throw new NotFoundError('Project not found.');
      }
      return {
        id: projectId,
        userId,
        headRevisionId: projectId === noCodeProjectId ? null : headRevisionId,
      };
    },
    clock: new FakeClock(new Date('2026-11-28T10:00:00.000Z')),
    configuration: { heartbeatIntervalMs },
  });
  const controllers = createProjectPreviewControllers(service, readUserIdFromTestHeader);
  const params = validateRequest(ProjectIdParamsSchema, 'params');

  const router = Router();
  router.get(
    '/api/projects/:projectId/preview',
    params,
    asyncHandler(controllers.getProjectPreviewController)
  );
  router.post(
    '/api/projects/:projectId/preview',
    params,
    asyncHandler(controllers.ensureProjectPreviewController)
  );
  router.post(
    '/api/projects/:projectId/preview/heartbeat',
    params,
    asyncHandler(controllers.sendProjectPreviewHeartbeatController)
  );
  router.post(
    '/api/projects/:projectId/preview/stop',
    params,
    asyncHandler(controllers.stopProjectPreviewController)
  );

  const app = express();
  app.use(express.json());
  app.use(router);
  app.use(notFoundHandler);
  app.use(errorHandler);
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => resolve());
  });
  const address = server.address();
  baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
});

afterAll(() => {
  server.close();
});

type Envelope = { success?: boolean; data?: Record<string, unknown>; message?: string };

async function send(method: string, path: string, userId: string | null = ownerId) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: userId ? { 'x-test-user-id': userId } : undefined,
  });
  return { status: response.status, body: (await response.json()) as Envelope };
}

describe('project preview controllers', () => {
  // TP15 (R12, R2)
  test('TP15 GET preview answers 200 "Preview loaded." with the active session', async () => {
    const { status, body } = await send('GET', `/api/projects/${readyProjectId}/preview`);

    expect(status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.message).toBe('Preview loaded.');
    expect((body.data?.preview as { status?: string } | null)?.status).toBe('ready');
  });

  // TP15 (R12, R4)
  test('TP15 POST preview for a preview ready at HEAD answers 200 "Preview is ready."', async () => {
    const { status, body } = await send('POST', `/api/projects/${readyProjectId}/preview`);

    expect(status).toBe(200);
    expect(body.message).toBe('Preview is ready.');
    expect(body.data?.queued).toBe(false);
  });

  // TP15 (R12, R5)
  test('TP15 POST preview that queues a job answers 202 "Preview is being prepared."', async () => {
    const { status, body } = await send('POST', `/api/projects/${pausedProjectId}/preview`);

    expect(status).toBe(202);
    expect(body.message).toBe('Preview is being prepared.');
    expect(body.data?.queued).toBe(true);
  });

  // TP15 (R12, R10)
  test('TP15 POST heartbeat answers 200 "Heartbeat recorded." with the next interval', async () => {
    const { status, body } = await send(
      'POST',
      `/api/projects/${readyProjectId}/preview/heartbeat`
    );

    expect(status).toBe(200);
    expect(body.message).toBe('Heartbeat recorded.');
    expect(body.data?.action).toBe('none');
    expect(body.data?.nextHeartbeatInMs).toBe(heartbeatIntervalMs);
  });

  // TP15 (R12, R11)
  test('TP15 POST stop answers 202 "Preview stop requested."', async () => {
    const { status, body } = await send('POST', `/api/projects/${readyProjectId}/preview/stop`);

    expect(status).toBe(202);
    expect(body.message).toBe('Preview stop requested.');
    expect(body.data).toEqual({ queued: true });
  });

  // TP15 (R1, E2)
  test('TP15 every preview endpoint answers 401 without a session user', async () => {
    for (const [method, suffix] of [
      ['GET', ''],
      ['POST', ''],
      ['POST', '/heartbeat'],
      ['POST', '/stop'],
    ] as const) {
      const { status } = await send(
        method,
        `/api/projects/${readyProjectId}/preview${suffix}`,
        null
      );
      expect(status).toBe(401);
    }
  });

  // TP15 (R1, E1)
  test("TP15 every preview endpoint answers 404 for another user's project", async () => {
    for (const [method, suffix] of [
      ['GET', ''],
      ['POST', ''],
      ['POST', '/heartbeat'],
      ['POST', '/stop'],
    ] as const) {
      const { status, body } = await send(
        method,
        `/api/projects/${strangerProjectId}/preview${suffix}`
      );
      expect(status).toBe(404);
      expect(body.message).toBe('Project not found.');
    }
  });

  // TP20 (R12, R3) — edge-case-finder
  test('TP20 POST preview on a project without code answers the 409 error envelope', async () => {
    const { status, body } = await send('POST', `/api/projects/${noCodeProjectId}/preview`);

    expect(status).toBe(409);
    expect(body).toEqual({
      success: false,
      statusCode: 409,
      message: 'The project has no code yet. Wait for the first generation to finish.',
    } as Envelope);
  });

  // TP20 (R12, R6)
  test('TP20 POST preview and stop answer the 503 error envelope when the queue is down', async () => {
    for (const suffix of ['', '/stop']) {
      const { status, body } = await send(
        'POST',
        `/api/projects/${brokenQueueProjectId}/preview${suffix}`
      );

      expect(status).toBe(503);
      expect(body).toEqual({
        success: false,
        statusCode: 503,
        message: 'Preview queue is unavailable. Please try again.',
      } as Envelope);
    }
  });

  // TP20 (R12, R9)
  test('TP20 POST heartbeat still answers 200 when the queue is down', async () => {
    const { status, body } = await send(
      'POST',
      `/api/projects/${brokenQueueProjectId}/preview/heartbeat`
    );

    expect(status).toBe(200);
    expect(body.message).toBe('Heartbeat recorded.');
    expect(body.data?.action).toBe('none');
  });
});
