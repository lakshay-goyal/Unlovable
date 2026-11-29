import { errorHandler } from 'backend/src/http/error-handler.ts';
import {
  createReadinessController,
  getHealth,
} from 'backend/src/modules/health/controllers/health.controller.ts';
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import express from 'express';

import type { ReadinessReport } from '@repo/shared-types/backend/modules/health/services/readiness.service';
import type { Server } from 'node:http';

let server: Server;
let baseUrl = '';
let nextReport: ReadinessReport = { database: 'ok', redis: 'ok' };

beforeAll(async () => {
  const app = express();
  app.get('/health', getHealth);
  app.get(
    '/health/ready',
    createReadinessController(async () => nextReport)
  );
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

async function get(path: string) {
  const response = await fetch(`${baseUrl}${path}`);
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

describe('health controller', () => {
  // TP17 (R10, E17)
  test('TP17 both dependencies down answers 503 naming both', async () => {
    nextReport = { database: 'down', redis: 'down' };

    const { status, body } = await get('/health/ready');

    expect(status).toBe(503);
    expect(body).toEqual({
      success: false,
      statusCode: 503,
      message: 'Backend is not ready: database=down, redis=down.',
      data: { database: 'down', redis: 'down' },
    });
  });

  test('TP17 one dependency down answers 503 with ok for the healthy one', async () => {
    nextReport = { database: 'down', redis: 'ok' };

    const { status, body } = await get('/health/ready');

    expect(status).toBe(503);
    expect(body.message).toBe('Backend is not ready: database=down, redis=ok.');
    expect(body.data).toEqual({ database: 'down', redis: 'ok' });
  });

  test('TP17 both dependencies ok answers 200', async () => {
    nextReport = { database: 'ok', redis: 'ok' };

    const { status, body } = await get('/health/ready');

    expect(status).toBe(200);
    expect(body).toEqual({
      success: true,
      data: { database: 'ok', redis: 'ok' },
      message: 'Backend is ready.',
    });
  });

  // TP18 (R11)
  test('TP18 liveness answers 200 ok and is a plain handler with no readiness checker', async () => {
    const { status, body } = await get('/health');

    expect(status).toBe(200);
    expect(body).toEqual({ success: true, data: { ok: true }, message: 'Backend is healthy.' });
  });
});
