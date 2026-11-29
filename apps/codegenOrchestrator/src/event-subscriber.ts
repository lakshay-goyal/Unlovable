/**
 * Redis → WebSocket event subscriber.
 *
 * Subscribes to the codegen events channel that the worker publishes to and hands
 * each event to the socket registry to broadcast to interested clients.
 * `EventSubscriber` (from pipeline-runtime) owns the subscribe loop + reconnect.
 */

import { CODEGEN_EVENTS_CHANNEL } from '@repo/config';
import { logPlanProcess, type CodeGenerationStreamEvent } from '@repo/config/plans';
import { EventSubscriber } from '@repo/pipeline-runtime';
import { parseCodeGenerationStreamEvent } from '@repo/validation';

import { createRedisClient, redisRetryMs } from './config';
import { socketRegistry } from './socket-registry';

export const eventSubscriber = new EventSubscriber<CodeGenerationStreamEvent>({
  channel: CODEGEN_EVENTS_CHANNEL,
  redisRetryMs,
  createClient: createRedisClient,
  parseEvent: parseCodeGenerationStreamEvent,
  onEvent: (event) => socketRegistry.broadcast(event),
  log: logPlanProcess,
  subscribeFailedStage: 'codegen.orchestrator.event.subscribe.failed',
  invalidEventStage: 'codegen.orchestrator.event.invalid',
  listenerFailedStage: 'codegen.orchestrator.event.broadcast.failed',
});
