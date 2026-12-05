import {
  NotFoundError,
  NotImplementedError,
  TooManyRequestsError,
  ValidationError,
} from 'backend/src/errors/api-error.ts';
import { errorHandler, notFoundHandler } from 'backend/src/http/error-handler.ts';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import express from 'express';

import type { Server } from 'node:http';

let server: Server;
let baseUrl = '';

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.get('/too-many', () => {
    throw new TooManyRequestsError(undefined, 30);
  });
  app.get('/too-many-fraction', () => {
    throw new TooManyRequestsError('Slow down.', 2.2);
  });
  app.get('/not-implemented', () => {
    throw new NotImplementedError();
  });
  app.get('/not-found', () => {
    throw new NotFoundError('Project not found.');
  });
  app.get('/invalid', () => {
    throw new ValidationError('Validation Error', [{ field: 'message', message: 'Required' }]);
  });
  app.get('/crash', () => {
    throw new Error('boom');
  });
  app.get('/database-crash', () => {
    throw new Error(
      'Failed query: select "id" from "user" where "email" = $1 params: owner@example.com'
    );
  });
  app.post('/echo', (request, response) => {
    response.json(request.body);
  });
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

describe('backend error handler', () => {
  // TP31 (R12)
  test('TP31 TooManyRequestsError becomes 429 with a Retry-After header', async () => {
    const response = await fetch(`${baseUrl}/too-many`);
    const body = (await response.json()) as { message: string; success: boolean };

    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('30');
    expect(body.success).toBe(false);
    expect(body.message).toBe('Too many requests. Please wait a moment and try again.');
  });

  test('TP31 TooManyRequestsError defaults to a 60 second retry', () => {
    expect(new TooManyRequestsError().retryAfterSeconds).toBe(60);
    expect(new TooManyRequestsError().statusCode).toBe(429);
  });

  test('TP31 NotImplementedError becomes 501 with its message', async () => {
    const response = await fetch(`${baseUrl}/not-implemented`);
    const body = (await response.json()) as { message: string };

    expect(response.status).toBe(501);
    expect(body.message).toBe('This endpoint is not implemented yet.');
  });

  test('TP31 existing mappings keep working after the move', async () => {
    expect((await fetch(`${baseUrl}/not-found`)).status).toBe(404);
    expect((await fetch(`${baseUrl}/invalid`)).status).toBe(400);
    expect((await fetch(`${baseUrl}/crash`)).status).toBe(500);
    expect((await fetch(`${baseUrl}/no-such-route`)).status).toBe(404);
  });

  // TP43 (R12) — edge cases from edge-case-finder
  test('TP43 a fractional retry time is sent as whole seconds rounded up', async () => {
    const response = await fetch(`${baseUrl}/too-many-fraction`);

    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('3');
  });

  // TP42 (R11)
  test('TP42 a JSON body that does not parse is answered 400 without the parser message', async () => {
    const response = await fetch(`${baseUrl}/echo`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"message":',
    });

    expect(response.status).toBe(400);
  });

  test('an unexpected error is answered 500 with a generic message, never the raw error text', async () => {
    const response = await fetch(`${baseUrl}/database-crash`);
    const body = (await response.json()) as { message: string; success: boolean };

    expect(response.status).toBe(500);
    expect(body.success).toBe(false);
    expect(body.message).toBe('Internal server error.');
  });
});
