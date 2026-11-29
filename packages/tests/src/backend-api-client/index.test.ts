import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

import { BackendApiClient } from '@repo/backend-api-client/src/index.ts';

type RecordedRequest = { method: string; path: string; cookie: string | null };

const recorded: RecordedRequest[] = [];
let server: ReturnType<typeof Bun.serve>;
let client: BackendApiClient;

beforeAll(() => {
  server = Bun.serve({
    port: 0,
    fetch(request) {
      const url = new URL(request.url);
      const rawPath = request.url.slice(url.origin.length);
      recorded.push({
        method: request.method,
        path: rawPath,
        cookie: request.headers.get('cookie'),
      });
      return Response.json({ success: true, data: { echoedPath: rawPath }, message: 'Success' });
    },
  });
  client = new BackendApiClient({
    baseURL: `http://127.0.0.1:${server.port}`,
    getAuthCookie: () => 'session=abc',
  });
});

afterAll(async () => {
  await server.stop(true);
});

const projectId = 'project 1/x';
const encodedProjectId = 'project%201%2Fx';
const revisionId = 'rev?1';
const encodedRevisionId = 'rev%3F1';

describe('BackendApiClient project methods', () => {
  // TP37 (R15)
  const cases: Array<{ name: string; call: () => Promise<unknown>; method: string; path: string }> =
    [
      {
        name: 'listProjects',
        call: () => client.listProjects(),
        method: 'GET',
        path: '/api/projects',
      },
      {
        name: 'getProject',
        call: () => client.getProject(projectId),
        method: 'GET',
        path: `/api/projects/${encodedProjectId}`,
      },
      {
        name: 'listProjectTurns',
        call: () => client.listProjectTurns(projectId, { limit: 20 }),
        method: 'GET',
        path: `/api/projects/${encodedProjectId}/turns?limit=20`,
      },
      {
        name: 'createProjectTurn',
        call: () => client.createProjectTurn(projectId, { message: 'Make it blue' }),
        method: 'POST',
        path: `/api/projects/${encodedProjectId}/turns`,
      },
      {
        name: 'listProjectRevisions',
        call: () => client.listProjectRevisions(projectId),
        method: 'GET',
        path: `/api/projects/${encodedProjectId}/revisions`,
      },
      {
        name: 'getProjectRevision',
        call: () => client.getProjectRevision(projectId, revisionId),
        method: 'GET',
        path: `/api/projects/${encodedProjectId}/revisions/${encodedRevisionId}`,
      },
      {
        name: 'getProjectRevisionDiff',
        call: () => client.getProjectRevisionDiff(projectId, revisionId),
        method: 'GET',
        path: `/api/projects/${encodedProjectId}/revisions/${encodedRevisionId}/diff`,
      },
      {
        name: 'revertProjectToRevision',
        call: () => client.revertProjectToRevision(projectId, revisionId),
        method: 'POST',
        path: `/api/projects/${encodedProjectId}/revisions/${encodedRevisionId}/revert`,
      },
      {
        name: 'getProjectPreview',
        call: () => client.getProjectPreview(projectId),
        method: 'GET',
        path: `/api/projects/${encodedProjectId}/preview`,
      },
      {
        name: 'ensureProjectPreview',
        call: () => client.ensureProjectPreview(projectId),
        method: 'POST',
        path: `/api/projects/${encodedProjectId}/preview`,
      },
      {
        name: 'sendProjectPreviewHeartbeat',
        call: () => client.sendProjectPreviewHeartbeat(projectId),
        method: 'POST',
        path: `/api/projects/${encodedProjectId}/preview/heartbeat`,
      },
      {
        name: 'stopProjectPreview',
        call: () => client.stopProjectPreview(projectId),
        method: 'POST',
        path: `/api/projects/${encodedProjectId}/preview/stop`,
      },
    ];

  for (const testCase of cases) {
    test(`TP37 ${testCase.name} sends ${testCase.method} to its path with encoded ids and the auth cookie`, async () => {
      recorded.length = 0;
      const result = await testCase.call();

      expect(recorded).toEqual([
        { method: testCase.method, path: testCase.path, cookie: 'session=abc' },
      ]);
      expect(result).toEqual({
        success: true,
        data: { echoedPath: testCase.path },
        message: 'Success',
      });
    });
  }
});
