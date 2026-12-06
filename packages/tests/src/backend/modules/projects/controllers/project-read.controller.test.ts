import { UnauthorizedError } from 'backend/src/errors/api-error.ts';
import { errorHandler, notFoundHandler } from 'backend/src/http/error-handler.ts';
import { asyncHandler, validateRequest } from 'backend/src/middleware/index.ts';
import { createProjectReadControllers } from 'backend/src/modules/projects/controllers/project-read.controller.ts';
import { ProjectReadService } from 'backend/src/modules/projects/services/project-read.service.ts';
import {
  ListRevisionsQuerySchema,
  ListTurnsQuerySchema,
  ProjectIdParamsSchema,
} from 'backend/src/modules/projects/validators/projects.schema.ts';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import express, { type Request, Router } from 'express';

import { InMemoryRevisionStore } from '../../../../project-revisions/testing';
import { InMemoryProjectReadRepository } from '../repositories/__tests__/in-memory-project-read-repository';

import type { Server } from 'node:http';

const ownerId = 'user-owner';
const projectId = '6f1c1c1e-1d2b-4a4e-9a51-3c7d1a2b3c4d';
const threadId = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const turnId = '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e';
const createdAt = new Date('2026-11-28T09:00:00.000Z');

/** Reads the signed-in user from a test header; no header means no session. */
async function readUserIdFromTestHeader(request: Request): Promise<string> {
  const userId = request.header('x-test-user-id');
  if (!userId) throw new UnauthorizedError('Please sign in to continue.');
  return userId;
}

let server: Server;
let baseUrl = '';
let revisionId = '';

beforeAll(async () => {
  const revisionStore = new InMemoryRevisionStore();
  const committed = await revisionStore.commitRevision({
    projectId,
    turnId,
    parentRevisionId: null,
    source: 'create',
    techStack: 'reactjs',
    title: 'First version',
    files: [{ path: 'src/App.tsx', content: 'export default 1' }],
  });
  revisionId = committed.revisionId;

  const repository = new InMemoryProjectReadRepository();
  repository.projects.push({
    id: projectId,
    userId: ownerId,
    name: 'Todo app',
    techStack: 'reactjs',
    headRevisionId: revisionId,
    originPlanId: null,
    archivedAt: null,
    createdAt,
    updatedAt: createdAt,
  });
  repository.threads.push({ id: threadId, projectId, createdAt });
  repository.revisions.push({
    id: revisionId,
    projectId,
    number: 1,
    parentRevisionId: null,
    turnId,
    source: 'create',
    fileCount: 1,
    bytes: 16,
    sha256: 'sha-1',
    buildStatus: 'unknown',
    createdAt,
  });
  repository.turns.push({
    id: turnId,
    projectId,
    threadId,
    userId: ownerId,
    kind: 'create',
    status: 'completed',
    jobId: 'job-1',
    userMessage: 'Build a todo app',
    assistantSummary: 'Built it.',
    planId: null,
    codeGenerationId: null,
    baseRevisionId: null,
    resultRevisionId: revisionId,
    parentTurnId: null,
    repairAttempt: 0,
    turnXmlKey: null,
    failureReason: null,
    errorMessage: null,
    startedAt: createdAt,
    completedAt: createdAt,
    createdAt,
    updatedAt: createdAt,
  });

  const service = new ProjectReadService({
    projectReadRepository: repository,
    revisionStore,
    getLanguageFromFilePath: () => 'typescript',
  });
  const controllers = createProjectReadControllers(service, readUserIdFromTestHeader);

  const router = Router();
  router.get('/api/projects', asyncHandler(controllers.listProjectsController));
  router.get(
    '/api/projects/:projectId',
    validateRequest(ProjectIdParamsSchema, 'params'),
    asyncHandler(controllers.getProjectController)
  );
  router.get(
    '/api/projects/:projectId/turns',
    validateRequest(ProjectIdParamsSchema, 'params'),
    validateRequest(ListTurnsQuerySchema, 'query'),
    asyncHandler(controllers.listProjectTurnsController)
  );
  router.get(
    '/api/projects/:projectId/revisions',
    validateRequest(ProjectIdParamsSchema, 'params'),
    validateRequest(ListRevisionsQuerySchema, 'query'),
    asyncHandler(controllers.listProjectRevisionsController)
  );
  // The shared revision fake issues ids like rev_1, so the revision routes here validate the
  // project id only; the UUID rule for :revisionId is covered by projects.routes.test.ts.
  router.get(
    '/api/projects/:projectId/revisions/:revisionId',
    validateRequest(ProjectIdParamsSchema.passthrough(), 'params'),
    asyncHandler(controllers.getProjectRevisionController)
  );
  router.get(
    '/api/projects/:projectId/revisions/:revisionId/diff',
    validateRequest(ProjectIdParamsSchema.passthrough(), 'params'),
    asyncHandler(controllers.getProjectRevisionDiffController)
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

async function get(path: string, userId?: string) {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: userId ? { 'x-test-user-id': userId } : undefined,
  });
  return {
    status: response.status,
    body: (await response.json()) as { success: boolean; data?: unknown; message?: string },
  };
}

function routes(): Array<{ path: string; message: string; dataKeys: string[] }> {
  // revisionId is only known after the store committed (rev_1 from the shared fake).
  const revisionPath = `/api/projects/${projectId}/revisions/${encodeURIComponent(revisionId)}`;
  return [
    { path: '/api/projects', message: 'Projects loaded.', dataKeys: ['projects'] },
    { path: `/api/projects/${projectId}`, message: 'Project loaded.', dataKeys: ['project'] },
    {
      path: `/api/projects/${projectId}/turns`,
      message: 'Turns loaded.',
      dataKeys: ['nextBeforeTurnId', 'turns'],
    },
    {
      path: `/api/projects/${projectId}/revisions`,
      message: 'Revisions loaded.',
      dataKeys: ['revisions'],
    },
    { path: revisionPath, message: 'Revision loaded.', dataKeys: ['files', 'revision'] },
    {
      path: `${revisionPath}/diff`,
      message: 'Revision diff loaded.',
      dataKeys: ['patch', 'revisionId'],
    },
  ];
}

describe('project read controllers', () => {
  // TP21 (R14)
  test('TP21 every read route without a session answers 401', async () => {
    for (const route of routes()) {
      const { status, body } = await get(route.path);
      expect({ path: route.path, status, success: body.success }).toEqual({
        path: route.path,
        status: 401,
        success: false,
      });
    }
  });

  test('TP21 every read route with a session returns the service data with 200', async () => {
    for (const route of routes()) {
      const { status, body } = await get(route.path, ownerId);
      expect({ path: route.path, status, message: body.message }).toEqual({
        path: route.path,
        status: 200,
        message: route.message,
      });
      expect(Object.keys(body.data as object).sort()).toEqual(route.dataKeys);
    }
  });

  test('TP21 list bodies carry the mapped DTOs', async () => {
    const projects = await get('/api/projects', ownerId);
    const turns = await get(`/api/projects/${projectId}/turns?limit=10`, ownerId);
    const revisions = await get(`/api/projects/${projectId}/revisions?limit=10`, ownerId);

    expect(projects.body.data).toEqual({
      projects: [
        {
          id: projectId,
          name: 'Todo app',
          techStack: 'reactjs',
          headRevisionId: revisionId,
          headRevisionNumber: 1,
          activePreviewStatus: null,
          createdAt: createdAt.toISOString(),
          updatedAt: createdAt.toISOString(),
        },
      ],
    });
    expect((turns.body.data as { turns: Array<{ id: string }> }).turns.map((t) => t.id)).toEqual([
      turnId,
    ]);
    expect(
      (revisions.body.data as { revisions: Array<{ number: number }> }).revisions.map(
        (r) => r.number
      )
    ).toEqual([1]);
  });

  test('beforeTurnId reaches the service: paging past the only turn answers an empty last page', async () => {
    const onlyPage = await get(`/api/projects/${projectId}/turns?limit=1`, ownerId);
    const olderPage = await get(
      `/api/projects/${projectId}/turns?limit=1&beforeTurnId=${turnId}`,
      ownerId
    );

    expect(onlyPage.body.data).toMatchObject({ nextBeforeTurnId: null });
    expect(olderPage.status).toBe(200);
    expect(olderPage.body.data).toEqual({ turns: [], nextBeforeTurnId: null });
  });

  test('a beforeTurnId that is not a turn id answers 400', async () => {
    const { status, body } = await get(
      `/api/projects/${projectId}/turns?beforeTurnId=2026-11-28T09:00:00.000Z`,
      ownerId
    );

    expect({ status, success: body.success }).toEqual({ status: 400, success: false });
  });

  test("TP21 another user's project answers 404 Project not found", async () => {
    const { status, body } = await get(`/api/projects/${projectId}`, 'user-stranger');

    expect(status).toBe(404);
    expect(body.message).toBe('Project not found.');
  });
});
