/**
 * Connected-client registry.
 *
 * Tracks every open playground WebSocket and, given a stream event, broadcasts it
 * to the sockets watching that job. `SocketRegistry` (from pipeline-runtime) does
 * the matching/logging; this module just wires the codegen-specific field
 * extractors and log stages.
 */

import { logPlanProcess, type CodeGenerationStreamEvent } from '@repo/config/plans';
import { SocketRegistry } from '@repo/pipeline-runtime';

import type { WebSocketData } from '@repo/types/codegenOrchestrator/config';

export const socketRegistry = new SocketRegistry<WebSocketData, CodeGenerationStreamEvent>({
  log: logPlanProcess,
  openStage: 'codegen.orchestrator.websocket.open',
  closeStage: 'codegen.orchestrator.websocket.close',
  noClientsStage: 'codegen.orchestrator.event.no_clients',
  getFields: (data) => ({
    jobId: data.jobId,
    planId: data.planId,
    codeGenerationId: data.codeGenerationId,
    userId: data.userId,
  }),
  getEventFields: (event) => ({
    jobId: event.jobId,
    planId: event.planId,
    codeGenerationId: event.codeGenerationId,
  }),
});
