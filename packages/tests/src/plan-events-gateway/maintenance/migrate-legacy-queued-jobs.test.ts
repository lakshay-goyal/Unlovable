import { describe, expect, test } from 'bun:test';
import { drainLegacyPlanLists } from 'plan-events-gateway/src/maintenance/migrate-legacy-queued-jobs.ts';

import { PLAN_REQUEST_QUEUE, PLAN_WORKER_QUEUE } from '@repo/service-integrations/constants';

import { InMemoryJobQueueProducer } from '../../durable-job-runtime/testing';

import { FakeLegacyListReader } from './__test-helpers__/fake-legacy-list-reader';

import type { PlanGenerateJobPayload } from '@repo/shared-types';
import type { PipelineLogger } from '@repo/shared-types/durable-job-runtime/index';
import type {
  EnqueueJobInput,
  EnqueueJobResult,
  JobQueueProducer,
} from '@repo/shared-types/durable-job-runtime/job-queue-types';

type LogLine = { level: string; stage: string; fields: Record<string, unknown> };

function createLogCollector() {
  const lines: LogLine[] = [];
  const log: PipelineLogger = (level, stage, fields = {}) => {
    lines.push({ level, stage, fields });
  };
  return { lines, log };
}

function legacyPlanRequest(planId: string, overrides: Record<string, unknown> = {}) {
  return {
    jobId: `job-${planId}`,
    planId,
    userId: 'user-1',
    prompt: 'A todo app',
    techStack: 'reactjs',
    mode: 'plan',
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

/** Wraps the in-memory producer; enqueueJob throws for the listed job ids (a Redis stream error). */
class SometimesFailingPlanQueue implements JobQueueProducer<PlanGenerateJobPayload> {
  readonly inner = new InMemoryJobQueueProducer<PlanGenerateJobPayload>();
  constructor(private readonly failingJobIds: Set<string>) {}

  async enqueueJob(input: EnqueueJobInput<PlanGenerateJobPayload>): Promise<EnqueueJobResult> {
    if (this.failingJobIds.has(input.jobId)) throw new Error('XADD failed: READONLY');
    return this.inner.enqueueJob(input);
  }
}

describe('drainLegacyPlanLists', () => {
  // TP07 (R2, R5, E8)
  test('TP07 requeues valid legacy plan jobs with their original jobId and counts a failed enqueue', async () => {
    const listReader = new FakeLegacyListReader();
    const planJobQueue = new SometimesFailingPlanQueue(new Set(['job-plan-broken']));
    const { lines, log } = createLogCollector();
    listReader.pushItem(PLAN_REQUEST_QUEUE, legacyPlanRequest('plan-a'));
    listReader.pushItem(PLAN_REQUEST_QUEUE, legacyPlanRequest('plan-broken'));
    listReader.pushItem(
      PLAN_WORKER_QUEUE,
      legacyPlanRequest('plan-b', {
        techStack: 'nextjs',
        mode: 'build',
        workerId: 'worker-1',
        assignedAt: '2026-01-01T00:00:01.000Z',
      })
    );

    const result = await drainLegacyPlanLists({ listReader, planJobQueue, log });

    expect(result).toEqual({ requeued: 2, failed: 1 });
    expect(
      planJobQueue.inner.enqueuedJobs.map((job) => ({ jobId: job.jobId, payload: job.payload }))
    ).toEqual([
      {
        jobId: 'job-plan-a',
        payload: {
          kind: 'plan.generate',
          planId: 'plan-a',
          userId: 'user-1',
          prompt: 'A todo app',
          techStack: 'reactjs',
          mode: 'plan',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      },
      {
        jobId: 'job-plan-b',
        payload: {
          kind: 'plan.generate',
          planId: 'plan-b',
          userId: 'user-1',
          prompt: 'A todo app',
          techStack: 'nextjs',
          mode: 'build',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      },
    ]);
    expect(
      lines.filter((line) => line.stage === 'orchestrator.legacy_drain.plan_requeued')
    ).toHaveLength(2);
    expect(lines).toContainEqual(
      expect.objectContaining({
        stage: 'orchestrator.legacy_drain.item_failed',
        fields: expect.objectContaining({ jobId: 'job-plan-broken', planId: 'plan-broken' }),
      })
    );
    expect(listReader.remainingItems(PLAN_REQUEST_QUEUE)).toBe(0);
    expect(listReader.remainingItems(PLAN_WORKER_QUEUE)).toBe(0);
  });

  test('TP07 a duplicate enqueue is counted as requeued', async () => {
    const listReader = new FakeLegacyListReader();
    const planJobQueue = new InMemoryJobQueueProducer<PlanGenerateJobPayload>();
    listReader.pushItem(PLAN_REQUEST_QUEUE, legacyPlanRequest('plan-a'));
    listReader.pushItem(PLAN_WORKER_QUEUE, legacyPlanRequest('plan-a'));

    const result = await drainLegacyPlanLists({
      listReader,
      planJobQueue,
      log: createLogCollector().log,
    });

    expect(result).toEqual({ requeued: 2, failed: 0 });
    expect(planJobQueue.enqueuedJobs).toHaveLength(1);
  });

  test('TP07 empty legacy lists drain to zeros', async () => {
    const result = await drainLegacyPlanLists({
      listReader: new FakeLegacyListReader(),
      planJobQueue: new InMemoryJobQueueProducer<PlanGenerateJobPayload>(),
      log: createLogCollector().log,
    });

    expect(result).toEqual({ requeued: 0, failed: 0 });
  });

  // TP13 (R2, R5, E14)
  test('TP13 items that do not match the plan job schema are failed and never enqueued', async () => {
    const listReader = new FakeLegacyListReader();
    const planJobQueue = new InMemoryJobQueueProducer<PlanGenerateJobPayload>();
    const { lines, log } = createLogCollector();
    listReader.pushItem(
      PLAN_REQUEST_QUEUE,
      legacyPlanRequest('plan-angular', { techStack: 'angular' })
    );
    listReader.pushItem(PLAN_REQUEST_QUEUE, legacyPlanRequest('', { jobId: 'job-empty-plan' }));
    listReader.pushItem(
      PLAN_REQUEST_QUEUE,
      legacyPlanRequest('plan-no-prompt', { prompt: undefined })
    );
    listReader.pushItem(PLAN_REQUEST_QUEUE, legacyPlanRequest('plan-ok'));

    const result = await drainLegacyPlanLists({ listReader, planJobQueue, log });

    expect(result).toEqual({ requeued: 1, failed: 3 });
    expect(planJobQueue.enqueuedJobs.map((job) => job.jobId)).toEqual(['job-plan-ok']);
    expect(
      lines.filter((line) => line.stage === 'orchestrator.legacy_drain.item_failed')
    ).toHaveLength(3);
  });

  // TP14 (R5, E13)
  test('TP14 a corrupt JSON item between valid ones is counted failed and the valid ones are requeued', async () => {
    const listReader = new FakeLegacyListReader();
    const planJobQueue = new InMemoryJobQueueProducer<PlanGenerateJobPayload>();
    listReader.pushItem(PLAN_REQUEST_QUEUE, legacyPlanRequest('plan-a'));
    listReader.pushUnparseableItem(PLAN_REQUEST_QUEUE);
    listReader.pushItem(PLAN_REQUEST_QUEUE, legacyPlanRequest('plan-b'));
    listReader.pushItem(PLAN_WORKER_QUEUE, legacyPlanRequest('plan-c'));

    const result = await drainLegacyPlanLists({
      listReader,
      planJobQueue,
      log: createLogCollector().log,
    });

    expect(result).toEqual({ requeued: 3, failed: 1 });
    expect(planJobQueue.enqueuedJobs.map((job) => job.jobId)).toEqual([
      'job-plan-a',
      'job-plan-b',
      'job-plan-c',
    ]);
  });

  // TP15 (R5, R12, E15)
  test('TP15 a reader that always rejects stops each list after one failure and the drain resolves', async () => {
    const { lines, log } = createLogCollector();
    const brokenReader = {
      async blockingPopJson<TValue>(): Promise<TValue | null> {
        throw new Error('connection closed');
      },
    };

    await drainLegacyPlanLists({
      listReader: brokenReader,
      planJobQueue: new InMemoryJobQueueProducer<PlanGenerateJobPayload>(),
      log,
    });

    expect(
      lines.filter((line) => line.stage === 'orchestrator.legacy_drain.item_failed')
    ).toHaveLength(2);
  });
});
