import { describe, expect, test } from 'bun:test';
import { STALE_PLAN_MESSAGE } from 'plan-events-gateway/src/generation-events-gateway-config.ts';
import { StalePlanRecoveryTask } from 'plan-events-gateway/src/maintenance/stale-plan-recovery.ts';

import { FakeClock } from '../../durable-job-runtime/testing';

import { InMemoryStalePlanRowsRepository } from './__test-helpers__/in-memory-stale-plan-rows.repository';

import type { PlanStreamEvent } from '@repo/service-integrations/plans';
import type { PipelineLogger } from '@repo/shared-types/durable-job-runtime/index';

const NOW = new Date('2026-06-01T12:00:00.000Z');
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);
const silentLog: PipelineLogger = () => undefined;

function createReaper(options: { failFirstPublish?: boolean } = {}) {
  const repository = new InMemoryStalePlanRowsRepository();
  const publishedEvents: PlanStreamEvent[] = [];
  let shouldFail = options.failFirstPublish ?? false;
  const reaper = new StalePlanRecoveryTask({
    repository,
    async publishPlanEvent(event) {
      if (shouldFail) {
        shouldFail = false;
        throw new Error('publish failed');
      }
      publishedEvents.push(event);
    },
    clock: new FakeClock(NOW),
    log: silentLog,
  });
  return { repository, publishedEvents, reaper };
}

describe('StalePlanRecoveryTask', () => {
  // TP08 (R9)
  test('TP08 fails only plans idle longer than 15 minutes and publishes one error event each', async () => {
    const { repository, publishedEvents, reaper } = createReaper();
    repository.addPlan({
      id: 'plan-14',
      jobId: 'job-14',
      status: 'running',
      updatedAt: minutesAgo(14),
    });
    repository.addPlan({
      id: 'plan-16',
      jobId: 'job-16',
      status: 'assigned',
      updatedAt: minutesAgo(16),
    });

    const result = await reaper.runOneReaperPass();

    expect(result).toEqual({ plans: 1 });
    expect(repository.plans.get('plan-14')?.status).toBe('running');
    expect(repository.plans.get('plan-16')).toMatchObject({
      status: 'failed',
      errorMessage: STALE_PLAN_MESSAGE,
    });
    expect(publishedEvents).toEqual([
      {
        type: 'error',
        jobId: 'job-16',
        planId: 'plan-16',
        workerId: 'plan-orchestrator-reaper',
        message: STALE_PLAN_MESSAGE,
        createdAt: NOW.toISOString(),
      },
    ]);
  });

  test('TP08 a stale plan without a job id publishes an empty jobId and completed plans are untouched', async () => {
    const { repository, publishedEvents, reaper } = createReaper();
    repository.addPlan({
      id: 'plan-no-job',
      jobId: null,
      status: 'queued',
      updatedAt: minutesAgo(30),
    });
    repository.addPlan({ id: 'plan-done', status: 'completed', updatedAt: minutesAgo(300) });

    await reaper.runOneReaperPass();

    expect(publishedEvents.map((event) => event.jobId)).toEqual(['']);
    expect(repository.plans.get('plan-done')?.status).toBe('completed');
  });

  test('TP08 running the pass twice publishes each event once', async () => {
    const { repository, publishedEvents, reaper } = createReaper();
    repository.addPlan({ id: 'plan-16', status: 'running', updatedAt: minutesAgo(16) });

    await reaper.runOneReaperPass();
    const second = await reaper.runOneReaperPass();

    expect(second).toEqual({ plans: 0 });
    expect(publishedEvents).toHaveLength(1);
  });

  // TP17 (R9, E17)
  test('TP17 a rejected publish is skipped and the pass still publishes the other plans and true counts', async () => {
    const { repository, publishedEvents, reaper } = createReaper({ failFirstPublish: true });
    repository.addPlan({ id: 'plan-a', status: 'running', updatedAt: minutesAgo(20) });
    repository.addPlan({ id: 'plan-b', status: 'running', updatedAt: minutesAgo(20) });

    const result = await reaper.runOneReaperPass();

    expect(result).toEqual({ plans: 2 });
    expect(publishedEvents).toHaveLength(1);
    expect(repository.plans.get('plan-a')?.status).toBe('failed');
    expect(repository.plans.get('plan-b')?.status).toBe('failed');
  });
});
