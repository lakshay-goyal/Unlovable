import { ForbiddenError } from 'backend/src/errors/api-error.ts';
import { allowConfiguredOrigins } from 'backend/src/http/cors-origin.ts';
import { errorHandler } from 'backend/src/http/error-handler.ts';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import express from 'express';

import type { Server } from 'node:http';

const checkOrigin = allowConfiguredOrigins(['https://app.example.test']);

/** What the cors middleware receives from the origin check. */
function decide(origin: string | undefined): { error: Error | null; allow?: boolean } {
  let decision: { error: Error | null; allow?: boolean } = { error: null };
  checkOrigin(origin, (error, allow) => {
    decision = { error, allow };
  });
  return decision;
}

let server: Server;
let baseUrl = '';

// The cors middleware hands the check's error to `next`; this route does the same.
beforeAll(async () => {
  const app = express();
  app.get('/from-origin', (request, _response, next) => {
    checkOrigin(request.header('origin'), (error) => next(error ?? undefined));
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

describe('CORS origin check', () => {
  test('an allowed origin and a request without an origin are allowed', () => {
    expect(decide('https://app.example.test')).toEqual({ error: null, allow: true });
    expect(decide(undefined)).toEqual({ error: null, allow: true });
  });

  test('an origin that is not allowed is refused with a 403 error that does not echo it', () => {
    const { error } = decide('https://evil.example.test');

    expect(error).toBeInstanceOf(ForbiddenError);
    expect((error as ForbiddenError).statusCode).toBe(403);
    expect(error?.message).not.toContain('evil');
  });

  test('the error handler answers the refused origin with 403, not 500', async () => {
    const response = await fetch(`${baseUrl}/from-origin`, {
      headers: { origin: 'https://evil.example.test' },
    });
    const body = (await response.json()) as { message: string };

    expect(response.status).toBe(403);
    expect(body.message).toBe('This origin is not allowed.');
  });
});
