import { randomUUID } from 'node:crypto';

import {
  createPlanStreamToken,
  logGenerationPipelineEvent,
} from '@repo/service-integrations/plans';
import { createRedisJsonClient, type RedisJsonClient } from '@repo/service-integrations/redis';
import { env } from '@repo/utils/config/backend';
import { PLAN_EVENTS_CHANNEL } from '@repo/utils/constants';

import { ServiceUnavailableError } from '../../../errors/api-error';
import { planJobQueue } from '../../../shared/queues/backend-job-queues';
import { planRepository } from '../repositories/plans.repository';

import { planStreamUrlService } from './stream-url.service';

import type { CreatePlanInput } from '../validators/plans.schema';
import type { PlanStreamEvent } from '@repo/shared-types';
import type {
  PlanSubmissionDependencies,
  PlanSubmissionResult,
} from '@repo/shared-types/backend/modules/plans/services/plan-submission.service';

export type { PlanSubmissionResult } from '@repo/shared-types/backend/modules/plans/services/plan-submission.service';

function errorMessageOf(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export class PlanSubmissionService {
  constructor(private readonly dependencies: PlanSubmissionDependencies) {}

  async submitPlanRequest(input: {
    userId: string;
    payload: CreatePlanInput;
  }): Promise<PlanSubmissionResult> {
    const { userId, payload } = input;
    const planId = randomUUID();
    const jobId = randomUUID();
    const createdAt = new Date().toISOString();

    // Step 1: store the plan as queued with its job id.
    const [plan] = await this.dependencies.planRepository.createPlan(userId, payload, {
      planId,
      jobId,
    });

    // Step 2: the token the client uses to open the plan WebSocket.
    const { token, expiresAt } = createPlanStreamToken({ jobId, planId, userId });

    // Step 3: the durable plan job; when Redis is down the plan fails instead of waiting forever.
    try {
      await this.dependencies.planJobQueue.enqueueJob({
        jobId,
        payload: {
          kind: 'plan.generate',
          planId,
          userId,
          prompt: payload.prompt,
          techStack: payload.techStack,
          mode: payload.mode,
          createdAt,
        },
      });
    } catch (error) {
      const message = errorMessageOf(error, 'Redis queue unavailable.');
      logGenerationPipelineEvent('error', 'backend.plan.submit.enqueue_failed', {
        userId,
        planId,
        jobId,
        error: message,
      });
      await this.dependencies.planRepository.markPlanQueueFailed(planId, message);
      throw new ServiceUnavailableError('Plan queue is unavailable. Start Redis and try again.');
    }

    // Step 4: tell open sockets the plan is queued. The job is already safe, so a failure only logs.
    await this.publishQueuedEvent({ jobId, planId, userId });

    logGenerationPipelineEvent('info', 'backend.plan.submit.queued', { userId, planId, jobId });

    return {
      plan: plan!,
      jobId,
      planId,
      stream: {
        url: planStreamUrlService.getPlanStreamUrl(jobId, token),
        token,
        expiresAt,
      },
    };
  }

  private async publishQueuedEvent(ids: { jobId: string; planId: string; userId: string }) {
    try {
      await this.dependencies.publishPlanEvent({
        type: 'queued',
        jobId: ids.jobId,
        planId: ids.planId,
        message: 'Plan request queued.',
        createdAt: new Date().toISOString(),
      });
    } catch (error) {
      logGenerationPipelineEvent('error', 'backend.events.publish.failed', {
        eventType: 'queued',
        planId: ids.planId,
        error: errorMessageOf(error, 'Unknown Redis error'),
      });
    }
  }
}

let planEventsClient: RedisJsonClient | null = null;

/** Production publisher: one Redis client, opened on the first event. */
async function publishPlanEventToRedis(event: PlanStreamEvent): Promise<void> {
  planEventsClient ??= createRedisJsonClient(env.redisUrl);
  await planEventsClient.publishJson(PLAN_EVENTS_CHANNEL, event);
}

export const planSubmissionService = new PlanSubmissionService({
  planRepository,
  planJobQueue,
  publishPlanEvent: publishPlanEventToRedis,
});
