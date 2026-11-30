/**
 * WebSocket server: the client-facing edge of the plan orchestrator.
 *
 * `/health` is a liveness probe that also reports dead-letter counts;
 * `/ws/plans` upgrades a connection after verifying the stream token against
 * the requested jobId, then registers the socket and replies with heartbeats
 * (on open and on every inbound message). Broadcasts come from the event subscriber.
 */

/**
 * WebSocket server: the client-facing edge of the plan orchestrator.
 *
 * `/health` is a liveness probe that also reports dead-letter counts;
 * `/ws/plans` upgrades a connection after verifying the stream token against
 * the requested jobId, then registers the socket and replies with heartbeats
 * (on open and on every inbound message). Broadcasts come from the event subscriber.
 */
/**
 * WebSocket server: the client-facing edge of the plan orchestrator.
 *
 * `/health` is a liveness probe that also reports dead-letter counts;
 * `/ws/plans` upgrades a connection after verifying the stream token against
 * the requested jobId, then registers the socket and replies with heartbeats
 * (on open and on every inbound message). Broadcasts come from the event subscriber.
 */
/**
 * WebSocket server: the client-facing edge of the plan orchestrator.
 *
 * `/health` is a liveness probe that also reports dead-letter counts;
 * `/ws/plans` upgrades a connection after verifying the stream token against
 * the requested jobId, then registers the socket and replies with heartbeats
 * (on open and on every inbound message). Broadcasts come from the event subscriber.
 */
import { sendWebSocketJson } from '@repo/durable-job-runtime';
import {
  logGenerationPipelineEvent,
  verifyPlanStreamToken,
  type PlanStreamEvent,
} from '@repo/service-integrations/plans';

import { port } from './generation-events-gateway-config';
import { planJobEventWebSocketRegistry } from './job-event-websocket-registry';

import type { WebSocketData } from '@repo/shared-types/plan-events-gateway/generation-events-gateway-config';
import type { StartPlanEventsWebSocketServerOptions } from '@repo/shared-types/plan-events-gateway/generation-events-websocket-server';

export function startPlanEventsWebSocketServer(
  options: StartPlanEventsWebSocketServerOptions = {}
) {
  const getDeadLetterCounts = options.getDeadLetterCounts ?? (() => ({}));

  const httpServer = Bun.serve<WebSocketData>({
    port,
    fetch(request, server) {
      const url = new URL(request.url);

      if (url.pathname === '/health') {
        logGenerationPipelineEvent('debug', 'orchestrator.health.request', {});
        return Response.json({ ok: true, deadLetterCounts: getDeadLetterCounts() });
      }

      if (url.pathname !== '/ws/plans') {
        return new Response('Not found.', { status: 404 });
      }

      const jobId = url.searchParams.get('jobId');
      const token = url.searchParams.get('token');

      if (!jobId || !token) {
        logGenerationPipelineEvent('warn', 'orchestrator.websocket.missing_credentials', {
          hasJobId: Boolean(jobId),
          hasToken: Boolean(token),
        });
        return new Response('Missing WebSocket credentials.', { status: 400 });
      }

      logGenerationPipelineEvent('info', 'orchestrator.websocket.upgrade.request', {
        jobId,
      });

      const payload = verifyPlanStreamToken(token, { jobId });

      if (!payload) {
        logGenerationPipelineEvent('warn', 'orchestrator.websocket.invalid_token', {
          jobId,
        });
        return new Response('Invalid or expired stream token.', { status: 401 });
      }

      logGenerationPipelineEvent('info', 'orchestrator.websocket.token.valid', {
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
            logGenerationPipelineEvent('warn', 'orchestrator.websocket.upgrade.failed', {
              jobId: payload.jobId,
              planId: payload.planId,
            });
            return new Response('WebSocket upgrade failed.', { status: 400 });
          })();
    },
    websocket: {
      open(socket) {
        planJobEventWebSocketRegistry.add(socket);
        sendWebSocketJson<PlanStreamEvent>(socket, {
          type: 'heartbeat',
          jobId: socket.data.jobId,
          planId: socket.data.planId,
          createdAt: new Date().toISOString(),
        });
      },
      close(socket) {
        planJobEventWebSocketRegistry.remove(socket);
      },
      message(socket) {
        logGenerationPipelineEvent('debug', 'orchestrator.websocket.message', {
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

  logGenerationPipelineEvent('info', 'orchestrator.server.listening', {
    port,
  });

  return httpServer;
}
