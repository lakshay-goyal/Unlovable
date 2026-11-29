/**
 * Redis → WebSocket event subscriber.
 *
 * Subscribes to the plan events channel the plan worker (and the reaper) publish
 * to and hands each event to the socket registry to broadcast to clients.
 * `EventSubscriber` (from pipeline-runtime) owns the subscribe loop + reconnect.
 */

import { PLAN_EVENTS_CHANNEL } from '@repo/config';
import { logPlanProcess, type PlanStreamEvent } from '@repo/config/plans';
import { EventSubscriber } from '@repo/pipeline-runtime';
import { parsePlanStreamEvent } from '@repo/validation';

import { createRedisClient, redisRetryMs } from './config';
import { socketRegistry } from './socket-registry';

export const eventSubscriber = new EventSubscriber<PlanStreamEvent>({
  channel: PLAN_EVENTS_CHANNEL,
  redisRetryMs,
  createClient: createRedisClient,
  parseEvent: parsePlanStreamEvent,
  onEvent: (event) => socketRegistry.broadcast(event),
  log: logPlanProcess,
  subscribeStartStage: 'orchestrator.event.subscribe.start',
  subscribeSuccessStage: 'orchestrator.event.subscribe.success',
  subscribeFailedStage: 'orchestrator.event.subscribe.failed',
  invalidEventStage: 'orchestrator.event.invalid',
  listenerFailedStage: 'orchestrator.event.broadcast.failed',
});
