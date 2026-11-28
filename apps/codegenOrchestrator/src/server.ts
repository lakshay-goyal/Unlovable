/**
 * WebSocket server: the client-facing edge of the orchestrator.
 *
 * `/health` is a liveness probe that also reports dead-letter counts; `/ws/codegen` upgrades a connection after
 * verifying the stream token against the requested jobId, then registers the
 * socket and replies with heartbeats (on open and on every inbound message) to
 * keep the connection warm. Broadcasts originate from the event subscriber.
 */

import {
  logPlanProcess,
  verifyCodeGenerationStreamToken,
  type CodeGenerationStreamEvent,
} from '@repo/config/plans';
import { sendWebSocketJson } from '@repo/pipeline-runtime';
import { port, type WebSocketData } from './config';
import { socketRegistry } from './socket-registry';

export type StartServerOptions = {
  /** Latest dead-letter counts for `/health`; empty until the monitor has run. */
  getDeadLetterCounts?: () => Record<string, number>;
};

export function startServer(options: StartServerOptions = {}) {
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
        socketRegistry.add(socket);
        sendWebSocketJson<CodeGenerationStreamEvent>(socket, {
          type: 'heartbeat',
          jobId: socket.data.jobId,
          codeGenerationId: socket.data.codeGenerationId,
          planId: socket.data.planId,
          createdAt: new Date().toISOString(),
        });
      },
      close(socket) {
        socketRegistry.remove(socket);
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

  logPlanProcess('info', 'codegen.orchestrator.server.listening', {
    port,
  });
  return server;
}
