/**
 * WebSocket server: the client-facing edge of the orchestrator.
 *
 * `/health` is a liveness probe that also reports dead-letter counts; `/ws/codegen` upgrades a connection after
 * verifying the stream token against the requested jobId, then registers the
 * socket and replies with heartbeats (on open and on every inbound message) to
 * keep the connection warm. Broadcasts originate from the event subscriber.
 */

/**
 * WebSocket server: the client-facing edge of the orchestrator.
 *
 * `/health` is a liveness probe that also reports dead-letter counts; `/ws/codegen` upgrades a connection after
 * verifying the stream token against the requested jobId, then registers the
 * socket and replies with heartbeats (on open and on every inbound message) to
 * keep the connection warm. Broadcasts originate from the event subscriber.
 */
/**
 * WebSocket server: the client-facing edge of the orchestrator.
 *
 * `/health` is a liveness probe that also reports dead-letter counts; `/ws/codegen` upgrades a connection after
 * verifying the stream token against the requested jobId, then registers the
 * socket and replies with heartbeats (on open and on every inbound message) to
 * keep the connection warm. Broadcasts originate from the event subscriber.
 */
/**
 * WebSocket server: the client-facing edge of the orchestrator.
 *
 * `/health` is a liveness probe that also reports dead-letter counts; `/ws/codegen` upgrades a connection after
 * verifying the stream token against the requested jobId, then registers the
 * socket and replies with heartbeats (on open and on every inbound message) to
 * keep the connection warm. Broadcasts originate from the event subscriber.
 */
import { sendWebSocketJson } from '@repo/durable-job-runtime';
import {
  logGenerationPipelineEvent,
  verifyCodeGenerationStreamToken,
  type CodeGenerationStreamEvent,
} from '@repo/service-integrations/plans';

import { port } from './generation-events-gateway-config';
import { codeGenerationJobEventWebSocketRegistry } from './job-event-websocket-registry';

import type { WebSocketData } from '@repo/shared-types/code-generation-events-gateway/generation-events-gateway-config';
import type { StartCodeGenerationEventsWebSocketServerOptions } from '@repo/shared-types/code-generation-events-gateway/generation-events-websocket-server';

export function startCodeGenerationEventsWebSocketServer(
  options: StartCodeGenerationEventsWebSocketServerOptions = {}
) {
  const getDeadLetterCounts = options.getDeadLetterCounts ?? (() => ({}));

  const server = Bun.serve<WebSocketData>({
    port,
    fetch(request, server) {
      const url = new URL(request.url);

      if (url.pathname === '/health') {
        return Response.json({ ok: true, deadLetterCounts: getDeadLetterCounts() });
      }

      if (url.pathname !== '/ws/codegen') {
        return new Response('Not found.', { status: 404 });
      }

      const jobId = url.searchParams.get('jobId');
      const token = url.searchParams.get('token');

      if (!jobId || !token) {
        return new Response('Missing WebSocket credentials.', { status: 400 });
      }

      const payload = verifyCodeGenerationStreamToken(token, { jobId });

      if (!payload) {
        return new Response('Invalid or expired stream token.', { status: 401 });
      }

      const upgraded = server.upgrade(request, {
        data: {
          jobId: payload.jobId,
          codeGenerationId: payload.codeGenerationId,
          planId: payload.planId,
          userId: payload.userId,
        },
      });

      return upgraded ? undefined : new Response('WebSocket upgrade failed.', { status: 400 });
    },
    websocket: {
      open(socket) {
        codeGenerationJobEventWebSocketRegistry.add(socket);
        sendWebSocketJson<CodeGenerationStreamEvent>(socket, {
          type: 'heartbeat',
          jobId: socket.data.jobId,
          codeGenerationId: socket.data.codeGenerationId,
          planId: socket.data.planId,
          createdAt: new Date().toISOString(),
        });
      },
      close(socket) {
        codeGenerationJobEventWebSocketRegistry.remove(socket);
      },
      message(socket) {
        sendWebSocketJson<CodeGenerationStreamEvent>(socket, {
          type: 'heartbeat',
          jobId: socket.data.jobId,
          codeGenerationId: socket.data.codeGenerationId,
          planId: socket.data.planId,
          createdAt: new Date().toISOString(),
        });
      },
    },
  });

  logGenerationPipelineEvent('info', 'codegen.orchestrator.server.listening', {
    port,
  });
  return server;
}
