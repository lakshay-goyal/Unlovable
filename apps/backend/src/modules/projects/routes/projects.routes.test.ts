import type { Server } from 'node:http';

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import express from 'express';

import { errorHandler, notFoundHandler } from '../../../http/error-handler';
import { projectsRouter } from './projects.routes';

const projectId = '6f1c1c1e-1d2b-4a4e-9a51-3c7d1a2b3c4d';
const revisionId = '0b7e8f9a-2c3d-4e5f-8a9b-1c2d3e4f5a6b';

let server: Server;
let baseUrl = '';

beforeAll(async () => {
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
});

async function send(method: string, path: string, body?: unknown) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as { message?: string } };
}

const routeTable: Array<{ method: string; path: string; body?: unknown; ownerSpec: string }> = [
  { method: 'GET', path: '/api/projects', ownerSpec: 'spec 10' },
  { method: 'GET', path: `/api/projects/${projectId}`, ownerSpec: 'spec 10' },
  { method: 'GET', path: `/api/projects/${projectId}/turns`, ownerSpec: 'spec 10' },
  { method: 'GET', path: `/api/projects/${projectId}/revisions`, ownerSpec: 'spec 10' },
  { method: 'GET', path: `/api/projects/${projectId}/revisions/${revisionId}`, ownerSpec: 'spec 10' },
  {
    method: 'GET',
    path: `/api/projects/${projectId}/revisions/${revisionId}/diff`,
    ownerSpec: 'spec 10',
  },
  { method: 'GET', path: `/api/projects/${projectId}/events`, ownerSpec: 'spec 10' },
  {
    method: 'POST',
    path: `/api/projects/${projectId}/turns`,
    body: { message: 'Make the header blue' },
    ownerSpec: 'spec 11',
  },
  {
    method: 'POST',
    path: `/api/projects/${projectId}/revisions/${revisionId}/revert`,
    ownerSpec: 'spec 11',
  },
  { method: 'GET', path: `/api/projects/${projectId}/preview`, ownerSpec: 'spec 12' },
  { method: 'POST', path: `/api/projects/${projectId}/preview`, ownerSpec: 'spec 12' },
  { method: 'POST', path: `/api/projects/${projectId}/preview/heartbeat`, ownerSpec: 'spec 12' },
  { method: 'POST', path: `/api/projects/${projectId}/preview/stop`, ownerSpec: 'spec 12' },
];

describe('projects router', () => {
  // TP30 (R11)
  for (const route of routeTable) {
    test(`TP30 ${route.method} ${route.path.replace(projectId, ':projectId').replace(revisionId, ':revisionId')} is registered and answers 501 naming ${route.ownerSpec}`, async () => {
      const { status, body } = await send(route.method, route.path, route.body);

      expect(status).toBe(501);
      expect(body.message).toContain(`It is built by ${route.ownerSpec} of feature 001-architecture-revamp.`);
    });
  }

  // TP29 (R11, E9)
  test('TP29 a malformed project id is answered 400 before the stub runs', async () => {
    const { status, body } = await send('GET', '/api/projects/not-a-uuid');

    expect(status).toBe(400);
    expect(body.message).toContain('Invalid project ID format. Must be a valid UUID.');
  });

  test('TP29 a valid project id reaches the stub and is answered 501 naming spec 10', async () => {
    const { status, body } = await send('GET', `/api/projects/${projectId}`);

    expect(status).toBe(501);
    expect(body.message).toBe(
      'GET /api/projects/:projectId is not implemented yet. It is built by spec 10 of feature 001-architecture-revamp.'
    );
  });

  test('TP29 a malformed revision id, query or body is answered 400', async () => {
    expect((await send('GET', `/api/projects/${projectId}/revisions/nope`)).status).toBe(400);
    expect((await send('GET', `/api/projects/${projectId}/turns?limit=0`)).status).toBe(400);
    expect((await send('GET', `/api/projects/${projectId}/revisions?limit=101`)).status).toBe(400);
    expect((await send('GET', `/api/projects/${projectId}/events?lastEventId=abc`)).status).toBe(400);
    expect((await send('POST', `/api/projects/${projectId}/turns`, { message: '   ' })).status).toBe(
      400
    );
    expect(
      (await send('POST', `/api/projects/${projectId}/turns`, { message: 'x'.repeat(4001) })).status
    ).toBe(400);
    expect((await send('POST', `/api/projects/${projectId}/turns`, {})).status).toBe(400);
  });

  // TP42 (R11) — edge cases from edge-case-finder
  test('TP42 a malformed JSON body is answered 400, not 500', async () => {
    const { status } = await send('POST', `/api/projects/${projectId}/turns`, '{"message":');

    expect(status).toBe(400);
  });
});
