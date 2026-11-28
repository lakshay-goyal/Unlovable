import { randomUUID } from 'node:crypto';

import { PLAN_EVENTS_CHANNEL } from '@repo/config';
import { createPlanStreamToken, logPlanProcess } from '@repo/config/plans';
import { redisJsonClient, type RedisJsonClient } from '@repo/config/redis';

import type { PlanGenerateJobPayload, PlanStreamEvent, StreamMetadata } from '@repo/types';

import { env } from '../../../config/env';
import { ServiceUnavailableError } from '../../../errors/api-error';
import { planJobQueue } from '../../../shared/queues/backend-job-queues';
import {
  planRepository,
  type PlanRepository,
  type PlanRow,
} from '../repositories/plans.repository';
import type { CreatePlanInput } from '../validators/plans.schema';
import { planStreamUrlService } from './stream-url.service';
import type { JobQueueProducer } from '@repo/types/pipeline-runtime/job-queue-types';

/** The body of today's 202 for POST /api/plans in plan mode. */
export type PlanSubmissionResult = {
  plan: PlanRow;
  jobId: string;
  planId: string;
  stream: StreamMetadata;
};

type PlanSubmissionDependencies = {
  planRepository: PlanRepository;
  planJobQueue: JobQueueProducer<PlanGenerateJobPayload>;
  /** Publishes on the plans:events pub/sub channel; may throw (the service logs and continues). */
  publishPlanEvent(event: PlanStreamEvent): Promise<void>;
};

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
      logPlanProcess('error', 'backend.plan.submit.enqueue_failed', {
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

    logPlanProcess('info', 'backend.plan.submit.queued', { userId, planId, jobId });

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
      logPlanProcess('error', 'backend.events.publish.failed', {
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
  planEventsClient ??= redisJsonClient(env.redisUrl);
  await planEventsClient.publishJson(PLAN_EVENTS_CHANNEL, event);
}

export const planSubmissionService = new PlanSubmissionService({
  planRepository,
  planJobQueue,
  publishPlanEvent: publishPlanEventToRedis,
});
