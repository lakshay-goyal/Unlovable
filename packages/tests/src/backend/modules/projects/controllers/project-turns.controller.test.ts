import { errorHandler, notFoundHandler } from 'backend/src/http/error-handler.ts';
import { projectsRouter } from 'backend/src/modules/projects/routes/projects.routes.ts';
import {
  ProjectRevertService,
  projectRevertService,
} from 'backend/src/modules/projects/services/project-revert.service.ts';
import {
  ProjectTurnsService,
  projectTurnsService,
} from 'backend/src/modules/projects/services/project-turns.service.ts';
import { afterAll, beforeAll, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test';
import express, { type Request } from 'express';

import { FakeClock, InMemoryJobQueueProducer } from '../../../../durable-job-runtime/testing';
import { InMemoryProjectTurnsRepository } from '../repositories/__fixtures__/in-memory-project-turns-repository';

import type { CodegenJobPayload, PreviewJobPayload, ProjectStreamEvent } from '@repo/shared-types';
import type {
  CommittedRevision,
  RevisionFile,
  RevisionStore,
} from '@repo/shared-types/project-revisions/revision-types';
import type { Server } from 'node:http';

// The session seam: a request is signed in as the user named in the x-test-user header.
await mock.module('backend/src/utils/auth-session.ts', () => ({
  getAuthSession: async (request: Request) => {
    const userId = request.headers['x-test-user'];
    return typeof userId === 'string' ? { user: { id: userId } } : null;
  },
}));

const ownerId = 'user-owner';
const strangerId = 'user-stranger';
const projectId = '6f1c1c1e-1d2b-4a4e-9a51-3c7d1a2b3c4d';
const defaultThreadId = '11111111-1111-4111-8111-111111111111';
const headRevisionId = '44444444-4444-4444-8444-444444444444';
const olderRevisionId = '22222222-2222-4222-8222-222222222222';
const now = new Date('2026-11-28T10:00:00.000Z');

const olderFiles: RevisionFile[] = [{ path: 'src/App.tsx', content: 'export default () => "v2";' }];

/** Hands back the older revision's files and commits them as revision #5. */
const fakeRevisionStore = {
  async loadRevisionFiles() {
    return olderFiles;
  },
  async commitRevision(): Promise<CommittedRevision> {
    return {
      revisionId: '55555555-5555-4555-8555-555555555555',
      revisionNumber: 5,
      snapshotKey: 'memory/snapshot.xml',
      manifestKey: 'memory/manifest.json',
      patchKey: null,
      sha256: 'b'.repeat(64),
      bytes: 26,
      fileCount: 1,
      changedPaths: ['src/App.tsx'],
      wasAlreadyCommitted: false,
    };
  },
} as unknown as RevisionStore;

function buildFakeBackedServices() {
  const clock = new FakeClock(now);
  const repository = new InMemoryProjectTurnsRepository(clock);
  repository.addProject({
    id: projectId,
    userId: ownerId,
    techStack: 'reactjs',
    headRevisionId,
    name: 'Todo app',
  });
  repository.addThread({ id: defaultThreadId, projectId });
  for (const [id, number] of [
    [olderRevisionId, 2],
    [headRevisionId, 4],
  ] as const) {
    repository.addRevision({
      id,
      projectId,
      number,
      parentRevisionId: null,
      turnId: null,
      source: 'edit',
      fileCount: 1,
      bytes: 26,
      sha256: 'a'.repeat(64),
      buildStatus: 'unknown',
      createdAt: now,
    });
  }
  const eventPublisher = { async publishProjectEventSafely(_event: ProjectStreamEvent) {} };
  let nextId = 1;
  const createId = () => `job-${nextId++}`;

  const turns = new ProjectTurnsService({
    projectTurnsRepository: repository,
    codegenJobQueue: new InMemoryJobQueueProducer<CodegenJobPayload>(),
    eventPublisher,
    assertUserCanStartAnotherGeneration: async () => undefined,
    createId,
    clock,
  });
  const revert = new ProjectRevertService({
    projectTurnsRepository: repository,
    revisionStore: fakeRevisionStore,
    previewJobQueue: new InMemoryJobQueueProducer<PreviewJobPayload>(),
    eventPublisher,
    createId,
    clock,
  });
  return { turns, revert };
}

let server: Server;
let baseUrl = '';

let fakes = buildFakeBackedServices();

beforeEach(() => {
  // Each test gets fresh fake-backed services, so a queued turn never leaks into the next test.
  fakes = buildFakeBackedServices();
});

beforeAll(async () => {
  // The production singletons delegate to the fake-backed services (Redis, S3 and Postgres replaced).
  spyOn(projectTurnsService, 'createEditTurnForUser').mockImplementation((input) =>
    fakes.turns.createEditTurnForUser(input)
  );
  spyOn(projectRevertService, 'revertProjectToRevisionForUser').mockImplementation((input) =>
    fakes.revert.revertProjectToRevisionForUser(input)
  );

  const app = express();
  app.use(express.json());
  app.use(projectsRouter);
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
  mock.restore();
});

type ResponseBody = { success: boolean; message: string; data?: Record<string, unknown> };

async function post(path: string, options: { userId?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (options.userId) headers['x-test-user'] = options.userId;
  const response = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(options.body ?? {}),
  });
  return { status: response.status, body: (await response.json()) as ResponseBody };
}

const turnsPath = `/api/projects/${projectId}/turns`;
const revertPath = `/api/projects/${projectId}/revisions/${olderRevisionId}/revert`;

describe('project turns controllers', () => {
  // TP16 (R13)
  test('TP16 both routes answer 401 without a session', async () => {
    expect((await post(turnsPath, { body: { message: 'Make it blue' } })).status).toBe(401);
    expect((await post(revertPath)).status).toBe(401);
  });

  // TP16 (R13)
  test("TP16 both routes answer 404 Project not found for another user's project", async () => {
    const turn = await post(turnsPath, { userId: strangerId, body: { message: 'Make it blue' } });
    const revert = await post(revertPath, { userId: strangerId });

    expect(turn.status).toBe(404);
    expect(turn.body.message).toBe('Project not found.');
    expect(revert.status).toBe(404);
    expect(revert.body.message).toBe('Project not found.');
  });

  // TP16 (R1, R13) + TP22 (R3): a body without threadId lands on the default thread
  test('TP16 TP22 the owner gets 202 with the queued turn on the default thread and the events URL', async () => {
    const { status, body } = await post(turnsPath, {
      userId: ownerId,
      body: { message: '  Make it blue  ' },
    });

    expect(status).toBe(202);
    expect(body.success).toBe(true);
    expect(body.message).toBe('Change request queued.');
    expect(body.data?.eventsUrl).toBe(`/api/projects/${projectId}/events`);
    expect(body.data?.turn).toMatchObject({
      projectId,
      threadId: defaultThreadId,
      kind: 'edit',
      status: 'queued',
      userMessage: 'Make it blue',
      baseRevisionId: headRevisionId,
    });
  });

  // TP16 (R8, R13)
  test('TP16 the owner gets 202 with the completed revert turn and the new revision', async () => {
    const { status, body } = await post(revertPath, { userId: ownerId });

    expect(status).toBe(202);
    expect(body.message).toBe('Revert committed.');
    expect(body.data?.turn).toMatchObject({
      kind: 'revert',
      status: 'completed',
      userMessage: 'Revert to revision #2',
      resultRevisionId: '55555555-5555-4555-8555-555555555555',
    });
    expect(body.data?.revision).toMatchObject({
      id: '55555555-5555-4555-8555-555555555555',
      number: 5,
      parentRevisionId: headRevisionId,
      source: 'revert',
    });
  });

  // TP16 (R1, E1)
  test('TP16 a message of only spaces answers 400 before the service runs', async () => {
    const { status } = await post(turnsPath, { userId: ownerId, body: { message: '    ' } });

    expect(status).toBe(400);
  });
});
