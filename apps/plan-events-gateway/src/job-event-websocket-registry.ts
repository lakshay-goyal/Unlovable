/**
 * Connected-client registry.
 *
 * Tracks every open plan WebSocket and, given a plan event, broadcasts it to the
 * sockets watching that job. `JobEventWebSocketRegistry` (from durable-job-runtime) does the
 * matching/logging; this module wires the plan field extractors and log stages.
 */

/**
 * Connected-client registry.
 *
 * Tracks every open plan WebSocket and, given a plan event, broadcasts it to the
 * sockets watching that job. `JobEventWebSocketRegistry` (from durable-job-runtime) does the
 * matching/logging; this module wires the plan field extractors and log stages.
 */
/**
 * Connected-client registry.
 *
 * Tracks every open plan WebSocket and, given a plan event, broadcasts it to the
 * sockets watching that job. `JobEventWebSocketRegistry` (from durable-job-runtime) does the
 * matching/logging; this module wires the plan field extractors and log stages.
 */
/**
 * Connected-client registry.
 *
 * Tracks every open plan WebSocket and, given a plan event, broadcasts it to the
 * sockets watching that job. `JobEventWebSocketRegistry` (from durable-job-runtime) does the
 * matching/logging; this module wires the plan field extractors and log stages.
 */
import { JobEventWebSocketRegistry } from '@repo/durable-job-runtime';
import { logGenerationPipelineEvent, type PlanStreamEvent } from '@repo/service-integrations/plans';

import type { WebSocketData } from '@repo/shared-types/plan-events-gateway/generation-events-gateway-config';

export const planJobEventWebSocketRegistry = new JobEventWebSocketRegistry<
  WebSocketData,
  PlanStreamEvent
>({
  log: logGenerationPipelineEvent,
  openStage: 'orchestrator.websocket.open',
  closeStage: 'orchestrator.websocket.close',
  noClientsStage: 'orchestrator.event.no_clients',
  broadcastStage: 'orchestrator.event.broadcast',
  getFields: (data) => ({
    jobId: data.jobId,
    planId: data.planId,
    userId: data.userId,
  }),
  getEventFields: (event) => ({
    jobId: event.jobId,
    planId: event.planId,
  }),
});
