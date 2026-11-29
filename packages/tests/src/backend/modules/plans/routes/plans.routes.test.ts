import { errorHandler, notFoundHandler } from 'backend/src/http/error-handler.ts';
import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from 'bun:test';
import express, { type RequestHandler } from 'express';

import type { Server } from 'node:http';

// Seams named by spec 13: the spec-14 rate limiter and the session reader.
// The recording limiter lets every request through unless its rule is blocked, then answers 429.
// @repo/database only needs a URL at import; no request below reaches the database (every one stops at 401, 429 or 400).
process.env.DATABASE_URL ??= 'postgresql://unused:unused@127.0.0.1:1/unused';
const blockedRules = new Set<string>();
// Bun module mocks are process-wide: keep the real exports so other test files importing this module still see them.
const actualRateLimitModule = {
  ...(await import('backend/src/modules/limits/middleware/rate-limit.middleware.ts')),
};
await mock.module('backend/src/modules/limits/middleware/rate-limit.middleware.ts', () => ({
  ...actualRateLimitModule,
  rateLimitRequests:
    (ruleName: string): RequestHandler =>
    (_request, response, next) => {
      if (blockedRules.has(ruleName)) {
        response.status(429).json({ success: false, message: `Rate limited by ${ruleName}.` });
        return;
      }
      next();
    },
}));
await mock.module('backend/src/utils/auth-session.ts', () => ({
  getAuthSession: async () => null,
}));

const { plansRouter } = await import('backend/src/modules/plans/routes/plans.routes.ts');

const planId = '6f1c1c1e-1d2b-4a4e-9a51-3c7d1a2b3c4d';
const codeGenerationId = '0b7e8f9a-2c3d-4e5f-8a9b-1c2d3e4f5a6b';

let server: Server;
let baseUrl = '';

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use(plansRouter);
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

beforeEach(() => {
  blockedRules.clear();
});

async function send(method: string, path: string, body?: unknown) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as { message?: string } };
}

const validPlanBody = { prompt: 'Build a todo app', techStack: 'reactjs', mode: 'plan' };

const everyRoute: Array<{ method: string; path: string; body?: unknown }> = [
  { method: 'POST', path: '/api/plans', body: validPlanBody },
  { method: 'GET', path: '/api/plans' },
  { method: 'GET', path: '/api/plans/latest' },
  { method: 'POST', path: `/api/plans/${planId}/approve` },
  { method: 'GET', path: `/api/plans/${planId}` },
  { method: 'GET', path: `/api/code-generations/${codeGenerationId}` },
  { method: 'GET', path: `/api/code-generations/${codeGenerationId}/events` },
  { method: 'POST', path: `/api/code-generations/${codeGenerationId}/restore-preview` },
];

describe('plans router', () => {
  // TP22 (R18) — already true today; kept as a regression guard for the controller rewrite
  for (const route of everyRoute) {
    test(`TP22 ${route.method} ${route.path} answers 401 without a session`, async () => {
      const { status } = await send(route.method, route.path, route.body);

      expect(status).toBe(401);
    });
  }

  // TP22 (R17)
  test('TP22 the plans.create limiter runs before body validation', async () => {
    // Arrange
    blockedRules.add('plans.create');

    // Act
    const { status, body } = await send('POST', '/api/plans', { prompt: '' });

    // Assert
    expect(status).toBe(429);
    expect(body.message).toBe('Rate limited by plans.create.');
  });

  test('TP22 the plans.approve limiter runs before params validation', async () => {
    // Arrange
    blockedRules.add('plans.approve');

    // Act
    const { status, body } = await send('POST', '/api/plans/not-a-uuid/approve');

    // Assert
    expect(status).toBe(429);
    expect(body.message).toBe('Rate limited by plans.approve.');
  });

  test('TP22 the codegen.restore limiter runs before params validation', async () => {
    // Arrange
    blockedRules.add('codegen.restore');

    // Act
    const { status, body } = await send('POST', '/api/code-generations/not-a-uuid/restore-preview');

    // Assert
    expect(status).toBe(429);
    expect(body.message).toBe('Rate limited by codegen.restore.');
  });

  test('a code generation events lastEventId that is not a stream entry id is answered 400', async () => {
    const { status, body } = await send(
      'GET',
      `/api/code-generations/${codeGenerationId}/events?lastEventId=abc`
    );

    expect(status).toBe(400);
    expect(body.message).toContain('lastEventId must be a stream entry id like 1700000000000-0.');
  });

  test('a repeated lastEventId query parameter is answered 400', async () => {
    const { status } = await send(
      'GET',
      `/api/code-generations/${codeGenerationId}/events?lastEventId=1-0&lastEventId=2-0`
    );

    expect(status).toBe(400);
  });

  test('a well-formed lastEventId passes validation and reaches the session check', async () => {
    const { status } = await send(
      'GET',
      `/api/code-generations/${codeGenerationId}/events?lastEventId=1700000000000-0`
    );

    expect(status).toBe(401);
  });

  test('TP22 read routes are not rate limited by the plans rules', async () => {
    // Arrange
    blockedRules.add('plans.create');
    blockedRules.add('plans.approve');
    blockedRules.add('codegen.restore');

    // Act
    const { status } = await send('GET', '/api/plans/not-a-uuid');

    // Assert
    expect(status).toBe(400);
  });
});
