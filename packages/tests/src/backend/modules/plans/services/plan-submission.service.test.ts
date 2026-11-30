import { ServiceUnavailableError } from 'backend/src/errors/api-error.ts';
import { PlanSubmissionService } from 'backend/src/modules/plans/services/plan-submission.service.ts';
import { describe, expect, test } from 'bun:test';

import { InMemoryJobQueueProducer } from '../../../../durable-job-runtime/testing';
import { createInMemoryPlansModuleRepositories } from '../repositories/__tests__/in-memory-plans-module-repositories';

import type { PlanGenerateJobPayload, PlanStreamEvent } from '@repo/shared-types';
import type {
  EnqueueJobInput,
  EnqueueJobResult,
  JobQueueProducer,
} from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

const userId = 'user-owner';
const payload = { prompt: 'Build a todo app', techStack: 'reactjs', mode: 'plan' } as const;

/** A plan queue whose Redis is down. */
class UnavailablePlanJobQueue implements JobQueueProducer<PlanGenerateJobPayload> {
  async enqueueJob(_input: EnqueueJobInput<PlanGenerateJobPayload>): Promise<EnqueueJobResult> {
    throw new Error('connect ECONNREFUSED 127.0.0.1:6379');
  }
}

function createService(
  setup: {
    queue?: JobQueueProducer<PlanGenerateJobPayload>;
    publishFails?: boolean;
  } = {}
) {
  const repositories = createInMemoryPlansModuleRepositories();
  const queue = new InMemoryJobQueueProducer<PlanGenerateJobPayload>();
  const publishedEvents: PlanStreamEvent[] = [];
  const service = new PlanSubmissionService({
    planRepository: repositories.planRepository,
    planJobQueue: setup.queue ?? queue,
    publishPlanEvent: async (event: PlanStreamEvent) => {
      if (setup.publishFails) throw new Error('redis publish failed');
      publishedEvents.push(event);
    },
  });
  return { service, store: repositories.store, queue, publishedEvents };
}

describe('PlanSubmissionService', () => {
  // TP01 (R1)
  test('TP01 submitting a plan stores it, queues a durable plan.generate job and announces it', async () => {
    // Arrange
    const { service, store, queue, publishedEvents } = createService();

    // Act
    const result = await service.submitPlanRequest({ userId, payload });

    // Assert
    expect(store.plans).toHaveLength(1);
    const storedPlan = store.plans[0]!;
    expect(storedPlan.status).toBe('queued');
    expect(result.planId).toBe(storedPlan.id);
    expect(result.jobId).toBe(storedPlan.jobId!);
    expect(result.plan.id).toBe(storedPlan.id);
    expect(result.stream.url).toContain('/ws/plans');
    expect(result.stream.url).toContain(`jobId=${result.jobId}`);
    expect(typeof result.stream.token).toBe('string');

    expect(queue.enqueuedJobs).toHaveLength(1);
    expect(queue.enqueuedJobs[0]!.jobId).toBe(result.jobId);
    expect(queue.enqueuedJobs[0]!.payload).toEqual({
      kind: 'plan.generate',
      planId: result.planId,
      userId,
      prompt: payload.prompt,
      techStack: payload.techStack,
      mode: payload.mode,
      createdAt: expect.any(String),
    });

    expect(publishedEvents).toEqual([
      {
        type: 'queued',
        jobId: result.jobId,
        planId: result.planId,
        message: 'Plan request queued.',
        createdAt: expect.any(String),
      },
    ]);
  });

  // TP02 (R2, E1)
  test('TP02 a plan queue that is down marks the plan failed and answers service unavailable', async () => {
    // Arrange
    const { service, store, publishedEvents } = createService({
      queue: new UnavailablePlanJobQueue(),
    });

    // Act
    const submission = service.submitPlanRequest({ userId, payload });

    // Assert
    await expect(submission).rejects.toBeInstanceOf(ServiceUnavailableError);
    await expect(submission).rejects.toThrow(
      'Plan queue is unavailable. Start Redis and try again.'
    );
    expect(store.plans[0]!.status).toBe('failed');
    expect(store.plans[0]!.errorMessage).toBe('connect ECONNREFUSED 127.0.0.1:6379');
    expect(publishedEvents).toEqual([]);
  });

  // TP28 (R1) — edge case from edge-case-finder
  test('TP28 a failing queued-event publish after a successful enqueue still answers and keeps the plan queued', async () => {
    // Arrange
    const { service, store, queue } = createService({ publishFails: true });

    // Act
    const result = await service.submitPlanRequest({ userId, payload });

    // Assert
    expect(result.planId).toBe(store.plans[0]!.id);
    expect(store.plans[0]!.status).toBe('queued');
    expect(queue.enqueuedJobs).toHaveLength(1);
  });
});
