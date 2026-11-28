/**
 * WebSocket server: the client-facing edge of the plan orchestrator.
 *
 * `/health` is a liveness probe that also reports dead-letter counts;
 * `/ws/plans` upgrades a connection after verifying the stream token against
 * the requested jobId, then registers the socket and replies with heartbeats
 * (on open and on every inbound message). Broadcasts come from the event subscriber.
 */

import { logPlanProcess, verifyPlanStreamToken, type PlanStreamEvent } from '@repo/config/plans';
import { sendWebSocketJson } from '@repo/pipeline-runtime';

import { port, type WebSocketData } from './config';
import { socketRegistry } from './socket-registry';

export type StartServerOptions = {
  /** Latest dead-letter counts for `/health`; empty until the monitor has run. */
  getDeadLetterCounts?: () => Record<string, number>;
};

export function startServer(options: StartServerOptions = {}) {
  const getDeadLetterCounts = options.getDeadLetterCounts ?? (() => ({}));

  const httpServer = Bun.serve<WebSocketData>({
    port,
    fetch(request, server) {
      const url = new URL(request.url);

      if (url.pathname === '/health') {
        logPlanProcess('debug', 'orchestrator.health.request', {});
        return Response.json({ ok: true, deadLetterCounts: getDeadLetterCounts() });
      }

      if (url.pathname !== '/ws/plans') {
        return new Response('Not found.', { status: 404 });
      }

      const jobId = url.searchParams.get('jobId');
      const token = url.searchParams.get('token');

      if (!jobId || !token) {
        logPlanProcess('warn', 'orchestrator.websocket.missing_credentials', {
          hasJobId: Boolean(jobId),
          hasToken: Boolean(token),
        });
        return new Response('Missing WebSocket credentials.', { status: 400 });
      }

      logPlanProcess('info', 'orchestrator.websocket.upgrade.request', {
        jobId,
      });

      const payload = verifyPlanStreamToken(token, { jobId });

      if (!payload) {
        logPlanProcess('warn', 'orchestrator.websocket.invalid_token', {
          jobId,
        });
        return new Response('Invalid or expired stream token.', { status: 401 });
      }

      logPlanProcess('info', 'orchestrator.websocket.token.valid', {
        jobId: payload.jobId,
        planId: payload.planId,
        userId: payload.userId,
      });

      const upgraded = server.upgrade(request, {
        data: {
          jobId: payload.jobId,
          planId: payload.planId,
          userId: payload.userId,
        },
      });

      return upgraded
        ? undefined
        : (() => {
            logPlanProcess('warn', 'orchestrator.websocket.upgrade.failed', {
              jobId: payload.jobId,
              planId: payload.planId,
            });
            return new Response('WebSocket upgrade failed.', { status: 400 });
          })();
    },
    websocket: {
      open(socket) {
        socketRegistry.add(socket);
        sendWebSocketJson<PlanStreamEvent>(socket, {
          type: 'heartbeat',
          jobId: socket.data.jobId,
          planId: socket.data.planId,
          createdAt: new Date().toISOString(),
        });
      },
      close(socket) {
        socketRegistry.remove(socket);
      },
      message(socket) {
        logPlanProcess('debug', 'orchestrator.websocket.message', {
          jobId: socket.data.jobId,
          planId: socket.data.planId,
        });
        sendWebSocketJson<PlanStreamEvent>(socket, {
          type: 'heartbeat',
          jobId: socket.data.jobId,
          planId: socket.data.planId,
          createdAt: new Date().toISOString(),
        });
      },
    },
  });

  logPlanProcess('info', 'orchestrator.server.listening', {
    port,
  });

  return httpServer;
}
