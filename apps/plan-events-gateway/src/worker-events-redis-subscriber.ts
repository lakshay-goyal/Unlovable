/**
 * Redis → WebSocket event subscriber.
 *
 * Subscribes to the plan events channel the plan worker (and the reaper) publish
 * to and hands each event to the socket registry to broadcast to clients.
 * `RedisJsonEventSubscriber` (from durable-job-runtime) owns the subscribe loop + reconnect.
 */

/**
 * Redis → WebSocket event subscriber.
 *
 * Subscribes to the plan events channel the plan worker (and the reaper) publish
 * to and hands each event to the socket registry to broadcast to clients.
 * `RedisJsonEventSubscriber` (from durable-job-runtime) owns the subscribe loop + reconnect.
 */
/**
 * Redis → WebSocket event subscriber.
 *
 * Subscribes to the plan events channel the plan worker (and the reaper) publish
 * to and hands each event to the socket registry to broadcast to clients.
 * `RedisJsonEventSubscriber` (from durable-job-runtime) owns the subscribe loop + reconnect.
 */
/**
 * Redis → WebSocket event subscriber.
 *
 * Subscribes to the plan events channel the plan worker (and the reaper) publish
 * to and hands each event to the socket registry to broadcast to clients.
 * `RedisJsonEventSubscriber` (from durable-job-runtime) owns the subscribe loop + reconnect.
 */
import { RedisJsonEventSubscriber } from '@repo/durable-job-runtime';
import { logGenerationPipelineEvent, type PlanStreamEvent } from '@repo/service-integrations/plans';
import { PLAN_EVENTS_CHANNEL } from '@repo/utils/constants';
import { parsePlanStreamEvent } from '@repo/validation-schemas';

import { createRedisClient, redisRetryMs } from './generation-events-gateway-config';
import { planJobEventWebSocketRegistry } from './job-event-websocket-registry';

export const planWorkerEventSubscriber = new RedisJsonEventSubscriber<PlanStreamEvent>({
  channel: PLAN_EVENTS_CHANNEL,
  redisRetryMs,
  createClient: createRedisClient,
  parseEvent: parsePlanStreamEvent,
  onEvent: (event) => planJobEventWebSocketRegistry.broadcast(event),
  log: logGenerationPipelineEvent,
  subscribeStartStage: 'orchestrator.event.subscribe.start',
  subscribeSuccessStage: 'orchestrator.event.subscribe.success',
  subscribeFailedStage: 'orchestrator.event.subscribe.failed',
  invalidEventStage: 'orchestrator.event.invalid',
  listenerFailedStage: 'orchestrator.event.broadcast.failed',
});
