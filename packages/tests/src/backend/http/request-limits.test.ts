import type { Server } from 'node:http';

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import express from 'express';

import { errorHandler } from 'backend/src/http/error-handler.ts';
import { JSON_BODY_LIMIT } from 'backend/src/http/request-limits.ts';

let server: Server;
let baseUrl = '';

// Wired like server.ts: the body parser with JSON_BODY_LIMIT, then the central error handler.
beforeAll(async () => {
  const app = express();
  app.use(express.json({ limit: JSON_BODY_LIMIT }));
  app.post('/echo-length', (request, response) => {
    response.json({ promptLength: String((request.body as { prompt?: string }).prompt).length });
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

async function postJson(body: string) {
  const response = await fetch(`${baseUrl}/echo-length`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  });
  return {
    status: response.status,
    body: (await response.json()) as { message?: string; promptLength?: number },
  };
}

describe('JSON body limit', () => {
  test('a JSON body over the limit is answered 413, not 500', async () => {
    const { status, body } = await postJson(JSON.stringify({ prompt: 'x'.repeat(200 * 1024) }));

    expect(status).toBe(413);
    expect(body.message).toBe('The request body is too large.');
  });

  test('a body holding the largest allowed prompt in 3-byte characters is still parsed', async () => {
    // 5000 UTF-16 units (the CreatePlanSchema max) of a BMP character that is 3 bytes in UTF-8.
    const { status, body } = await postJson(JSON.stringify({ prompt: '\u4e2d'.repeat(5000) }));

    expect(status).toBe(200);
    expect(body.promptLength).toBe(5000);
  });
});
