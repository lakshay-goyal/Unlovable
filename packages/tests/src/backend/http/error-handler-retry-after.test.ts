import type { Server } from 'node:http';

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import express from 'express';

import { TooManyRequestsError } from 'backend/src/errors/api-error.ts';
import { errorHandler } from 'backend/src/http/error-handler.ts';

let server: Server;
let baseUrl = '';

beforeAll(async () => {
  const app = express();
  app.get('/infinite', () => {
    throw new TooManyRequestsError(undefined, Number.POSITIVE_INFINITY);
  });
  app.get('/not-a-number', () => {
    throw new TooManyRequestsError(undefined, Number.NaN);
  });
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

describe('backend error handler Retry-After', () => {
  // TP43 (R12) — a non-finite wait never reaches the header.
  test('an infinite retry wait falls back to Retry-After 60', async () => {
    const response = await fetch(`${baseUrl}/infinite`);

    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('60');
  });

  test('a NaN retry wait falls back to Retry-After 60', async () => {
    const response = await fetch(`${baseUrl}/not-a-number`);

    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('60');
  });
});
