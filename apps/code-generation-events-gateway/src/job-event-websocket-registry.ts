/**
 * Connected-client registry.
 *
 * Tracks every open playground WebSocket and, given a stream event, broadcasts it
 * to the sockets watching that job. `JobEventWebSocketRegistry` (from durable-job-runtime) does
 * the matching/logging; this module just wires the codegen-specific field
 * extractors and log stages.
 */

/**
 * Connected-client registry.
 *
 * Tracks every open playground WebSocket and, given a stream event, broadcasts it
 * to the sockets watching that job. `JobEventWebSocketRegistry` (from durable-job-runtime) does
 * the matching/logging; this module just wires the codegen-specific field
 * extractors and log stages.
 */
/**
 * Connected-client registry.
 *
 * Tracks every open playground WebSocket and, given a stream event, broadcasts it
 * to the sockets watching that job. `JobEventWebSocketRegistry` (from durable-job-runtime) does
 * the matching/logging; this module just wires the codegen-specific field
 * extractors and log stages.
 */
/**
 * Connected-client registry.
 *
 * Tracks every open playground WebSocket and, given a stream event, broadcasts it
 * to the sockets watching that job. `JobEventWebSocketRegistry` (from durable-job-runtime) does
 * the matching/logging; this module just wires the codegen-specific field
 * extractors and log stages.
 */
import { JobEventWebSocketRegistry } from '@repo/durable-job-runtime';
import {
  logGenerationPipelineEvent,
  type CodeGenerationStreamEvent,
} from '@repo/service-integrations/plans';

import type { WebSocketData } from '@repo/shared-types/code-generation-events-gateway/generation-events-gateway-config';

export const codeGenerationJobEventWebSocketRegistry = new JobEventWebSocketRegistry<
  WebSocketData,
  CodeGenerationStreamEvent
>({
  log: logGenerationPipelineEvent,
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
