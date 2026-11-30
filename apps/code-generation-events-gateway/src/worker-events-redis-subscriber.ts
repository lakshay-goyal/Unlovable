/**
 * Redis → WebSocket event subscriber.
 *
 * Subscribes to the codegen events channel that the worker publishes to and hands
 * each event to the socket registry to broadcast to interested clients.
 * `RedisJsonEventSubscriber` (from durable-job-runtime) owns the subscribe loop + reconnect.
 */

/**
 * Redis → WebSocket event subscriber.
 *
 * Subscribes to the codegen events channel that the worker publishes to and hands
 * each event to the socket registry to broadcast to interested clients.
 * `RedisJsonEventSubscriber` (from durable-job-runtime) owns the subscribe loop + reconnect.
 */
/**
 * Redis → WebSocket event subscriber.
 *
 * Subscribes to the codegen events channel that the worker publishes to and hands
 * each event to the socket registry to broadcast to interested clients.
 * `RedisJsonEventSubscriber` (from durable-job-runtime) owns the subscribe loop + reconnect.
 */
/**
 * Redis → WebSocket event subscriber.
 *
 * Subscribes to the codegen events channel that the worker publishes to and hands
 * each event to the socket registry to broadcast to interested clients.
 * `RedisJsonEventSubscriber` (from durable-job-runtime) owns the subscribe loop + reconnect.
 */
import { RedisJsonEventSubscriber } from '@repo/durable-job-runtime';
import {
  logGenerationPipelineEvent,
  type CodeGenerationStreamEvent,
} from '@repo/service-integrations/plans';
import { CODEGEN_EVENTS_CHANNEL } from '@repo/utils/constants';
import { parseCodeGenerationStreamEvent } from '@repo/validation-schemas';

import { createRedisClient, redisRetryMs } from './generation-events-gateway-config';
import { codeGenerationJobEventWebSocketRegistry } from './job-event-websocket-registry';

export const codeGenerationWorkerEventSubscriber =
  new RedisJsonEventSubscriber<CodeGenerationStreamEvent>({
    channel: CODEGEN_EVENTS_CHANNEL,
    redisRetryMs,
    createClient: createRedisClient,
    parseEvent: parseCodeGenerationStreamEvent,
    onEvent: (event) => codeGenerationJobEventWebSocketRegistry.broadcast(event),
    log: logGenerationPipelineEvent,
    subscribeFailedStage: 'codegen.orchestrator.event.subscribe.failed',
    invalidEventStage: 'codegen.orchestrator.event.invalid',
    listenerFailedStage: 'codegen.orchestrator.event.broadcast.failed',
  });
