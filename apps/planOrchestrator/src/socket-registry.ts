/**
 * Connected-client registry.
 *
 * Tracks every open plan WebSocket and, given a plan event, broadcasts it to the
 * sockets watching that job. `SocketRegistry` (from pipeline-runtime) does the
 * matching/logging; this module wires the plan field extractors and log stages.
 */

import { logPlanProcess, type PlanStreamEvent } from '@repo/config/plans';
import { SocketRegistry } from '@repo/pipeline-runtime';

import type { WebSocketData } from '@repo/types/planOrchestrator/config';

export const socketRegistry = new SocketRegistry<WebSocketData, PlanStreamEvent>({
  log: logPlanProcess,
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
