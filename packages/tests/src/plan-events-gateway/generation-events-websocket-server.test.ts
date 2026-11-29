import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

// TP12 (R1, R11): the split-out plan orchestrator server keeps its routes and adds dead-letter counts to /health.
// A free port is chosen before config.ts is loaded, so the test never collides with a running orchestrator.
const probe = Bun.serve({ port: 0, fetch: () => new Response('') });
const testPort = probe.port;
await probe.stop(true);
process.env.PLAN_ORCHESTRATOR_PORT = String(testPort);

const baseUrl = `http://localhost:${testPort}`;
let startedServer: unknown;

describe('plan orchestrator server', () => {
  beforeAll(async () => {
    const { startPlanEventsWebSocketServer } =
      await import('plan-events-gateway/src/generation-events-websocket-server.ts');
    startedServer = startPlanEventsWebSocketServer({
      getDeadLetterCounts: () => ({ 'stream:jobs:plan:dead': 4 }),
    });
  });

  afterAll(() => {
    (startedServer as { stop?: (closeActiveConnections?: boolean) => void } | undefined)?.stop?.(
      true
    );
  });

  test('TP12 /health returns ok with the injected dead-letter counts', async () => {
    const response = await fetch(`${baseUrl}/health`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      deadLetterCounts: { 'stream:jobs:plan:dead': 4 },
    });
  });

  test('TP12 an unknown path is 404', async () => {
    const response = await fetch(`${baseUrl}/ws/codegen`);

    expect(response.status).toBe(404);
    expect(await response.text()).toBe('Not found.');
  });

  test('TP12 the plan socket path without credentials is 400', async () => {
    const response = await fetch(`${baseUrl}/ws/plans?jobId=job-1`);

    expect(response.status).toBe(400);
    expect(await response.text()).toBe('Missing WebSocket credentials.');
  });
});
