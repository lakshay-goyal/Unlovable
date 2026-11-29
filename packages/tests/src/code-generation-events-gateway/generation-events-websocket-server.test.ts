import { afterAll, beforeAll, describe, expect, test } from 'bun:test';

// R11: the codegen orchestrator server keeps its routes and adds dead-letter counts to /health.
// A free port is chosen before config.ts is loaded, so the test never collides with a running orchestrator.
const probe = Bun.serve({ port: 0, fetch: () => new Response('') });
const testPort = probe.port;
await probe.stop(true);
process.env.CODEGEN_ORCHESTRATOR_PORT = String(testPort);

const baseUrl = `http://localhost:${testPort}`;
let startedServer: unknown;

describe('codegen orchestrator server', () => {
  beforeAll(async () => {
    const { startCodeGenerationEventsWebSocketServer } =
      await import('code-generation-events-gateway/src/generation-events-websocket-server.ts');
    startedServer = startCodeGenerationEventsWebSocketServer({
      getDeadLetterCounts: () => ({ 'stream:jobs:codegen:dead': 3 }),
    });
  });

  afterAll(() => {
    (startedServer as { stop?: (closeActiveConnections?: boolean) => void } | undefined)?.stop?.(
      true
    );
  });

  test('/health returns ok with the injected dead-letter counts', async () => {
    const response = await fetch(`${baseUrl}/health`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      deadLetterCounts: { 'stream:jobs:codegen:dead': 3 },
    });
  });

  test('an unknown path is 404', async () => {
    const response = await fetch(`${baseUrl}/ws/plans`);

    expect(response.status).toBe(404);
    expect(await response.text()).toBe('Not found.');
  });

  test('the codegen socket path without credentials is 400', async () => {
    const response = await fetch(`${baseUrl}/ws/codegen?jobId=job-1`);

    expect(response.status).toBe(400);
    expect(await response.text()).toBe('Missing WebSocket credentials.');
  });
});
