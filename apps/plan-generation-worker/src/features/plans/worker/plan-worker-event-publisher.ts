import { PLAN_EVENTS_CHANNEL } from '@repo/service-integrations';
import { logGenerationPipelineEvent, type PlanStreamEvent } from '@repo/service-integrations/plans';

import { createRedisClient } from './plan-worker-redis-client';

/**
 * Dedicated Redis client for publishing stream events. Reconnected on failure
 * so a transient Redis outage does not permanently break event delivery.
 */
let eventClient = createRedisClient();

async function publish(event: PlanStreamEvent) {
  logGenerationPipelineEvent('debug', 'worker.event.publish.start', {
    jobId: event.jobId,
    planId: event.planId,
    eventType: event.type,
    channel: PLAN_EVENTS_CHANNEL,
  });
  await eventClient.publishJson(PLAN_EVENTS_CHANNEL, event);
  logGenerationPipelineEvent('debug', 'worker.event.publish.success', {
    jobId: event.jobId,
    planId: event.planId,
    eventType: event.type,
    channel: PLAN_EVENTS_CHANNEL,
  });
}

/** Publish an event, swallowing and logging errors after reconnecting. */
export async function publishSafely(event: PlanStreamEvent) {
  try {
    await publish(event);
  } catch (error) {
    logGenerationPipelineEvent('error', 'worker.event.publish.failed', {
      jobId: event.jobId,
      planId: event.planId,
      eventType: event.type,
      error: error instanceof Error ? error.message : 'Unknown Redis error',
    });
    await eventClient.disconnect();
    eventClient = createRedisClient();
  }
}
