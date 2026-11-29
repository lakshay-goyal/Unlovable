import { afterEach, describe, expect, test } from 'bun:test';
import {
  DEAD_LETTERED_PLAN_MESSAGE,
  PLAN_JOB_BLOCK_TIMEOUT_MS,
  PLAN_JOB_LEASE_EXTEND_INTERVAL_MS,
  PLAN_JOB_RECLAIM_IDLE_MS,
  PLAN_WORKER_CONCURRENCY,
} from 'plan-generation-worker/src/features/plans/plan-generation-config.ts';
import {
  createPlanDeadLetterHandler,
  createPlanJobHandler,
  startPlanJobConsumer,
  stopPlanJobConsumer,
} from 'plan-generation-worker/src/features/plans/worker/plan-job-consumer.ts';

import { PermanentJobFailure } from '@repo/durable-job-runtime';
import {
  JOB_DEFAULT_MAX_ATTEMPTS,
  JOB_RETRY_DELAYS_MS,
  PLAN_JOBS_STREAM,
  PLAN_WORKERS_GROUP,
} from '@repo/service-integrations';
import { parsePlanJobPayload } from '@repo/validation-schemas';

import { createPlanJobTestHarness } from './__tests__/plan-job-test-fixtures';

import type { PlanGenerateJobPayload } from '@repo/shared-types';
import type {
  JobConsumerOptions,
  JobEnvelope,
  JobHandlerContext,
} from '@repo/shared-types/durable-job-runtime/job-queue-types';

const payload: PlanGenerateJobPayload = {
  kind: 'plan.generate',
  planId: 'plan-1',
  userId: 'user-1',
  prompt: 'Build a todo app',
  techStack: 'reactjs',
  mode: 'build',
  createdAt: '2026-11-28T09:00:00.000Z',
};

function envelope(
  overrides: Partial<PlanGenerateJobPayload> = {}
): JobEnvelope<PlanGenerateJobPayload> {
  return {
    jobId: 'job-1',
    attempt: 1,
    enqueuedAt: '2026-11-28T09:00:00.000Z',
    availableAt: '2026-11-28T09:00:00.000Z',
    traceId: 'trace-1',
    payload: { ...payload, ...overrides },
  };
}

const context: JobHandlerContext = {
  jobId: 'job-1',
  workerName: 'plan-host-a-1',
  attempt: 1,
  extendLease: async () => undefined,
};

describe('createPlanJobHandler', () => {
  // TP08 (R2)
  test('TP08 a delivered envelope becomes a PlanWorkerJob named for the consumer worker', async () => {
    const harness = createPlanJobTestHarness();
    harness.repository.seedPlan('plan-1', 'queued');
    const handleJob = createPlanJobHandler(harness.dependencies);

    await handleJob(envelope(), context);

    expect(harness.repository.claimedJobs).toEqual([
      {
        jobId: 'job-1',
        planId: 'plan-1',
        userId: 'user-1',
        prompt: 'Build a todo app',
        techStack: 'reactjs',
        mode: 'build',
        createdAt: '2026-11-28T09:00:00.000Z',
        workerId: 'plan-host-a-1',
        assignedAt: '2026-11-28T10:00:00.000Z',
      },
    ]);
    expect(harness.publishedEvents[0]).toMatchObject({
      type: 'claimed',
      jobId: 'job-1',
      planId: 'plan-1',
      workerId: 'plan-host-a-1',
    });
    expect(harness.repository.row('plan-1')?.status).toBe('completed');
  });

  // TP08 (R2, E3)
  test('TP08 a job for a deleted plan raises PermanentJobFailure so it is not retried', async () => {
    const harness = createPlanJobTestHarness();
    const handleJob = createPlanJobHandler(harness.dependencies);

    await expect(handleJob(envelope({ planId: 'deleted-plan' }), context)).rejects.toBeInstanceOf(
      PermanentJobFailure
    );
    expect(harness.publishedEvents).toEqual([]);
  });

  // TP08 (R4) — stage failures finish the job; the queue must not see a rejection
  test('TP08 a stage failure resolves the handler so the queue does not retry it', async () => {
    const harness = createPlanJobTestHarness();
    harness.repository.seedPlan('plan-1', 'queued');
    harness.dependencies.stages = {
      ...harness.dependencies.stages,
      buildDesignPlan: async () => {
        throw new Error('design failed');
      },
    };
    const handleJob = createPlanJobHandler(harness.dependencies);

    await expect(handleJob(envelope(), context)).resolves.toBeUndefined();
    expect(harness.repository.row('plan-1')?.status).toBe('failed');
  });

  // TP08 (R5, E5) — infrastructure failures reach the queue so it retries with back-off
  test('TP08 a claim failure rejects the handler so the queue retries it', async () => {
    const harness = createPlanJobTestHarness();
    harness.repository.seedPlan('plan-1', 'queued');
    harness.repository.claimError = new Error('connect ECONNREFUSED');
    const handleJob = createPlanJobHandler(harness.dependencies);

    await expect(handleJob(envelope(), context)).rejects.toThrow('connect ECONNREFUSED');
    expect(harness.repository.row('plan-1')?.status).toBe('queued');
  });
});

describe('createPlanDeadLetterHandler', () => {
  // TP09 (R6, E5)
  test('TP09 a dead-lettered job fails its plan with the stopped message and one error event', async () => {
    const harness = createPlanJobTestHarness();
    harness.repository.seedPlan('plan-1', 'running');
    const onJobDeadLettered = createPlanDeadLetterHandler(harness.dependencies);

    await onJobDeadLettered({
      envelope: envelope(),
      rawEntry: JSON.stringify(envelope()),
      errorMessage: 'connect ECONNREFUSED',
    });

    const row = harness.repository.row('plan-1');
    expect(row?.status).toBe('failed');
    expect(row?.errorMessage).toBe(DEAD_LETTERED_PLAN_MESSAGE);
    expect(DEAD_LETTERED_PLAN_MESSAGE).toBe(
      'This plan request failed too many times and was stopped. Please try again.'
    );
    expect(harness.publishedEvents).toHaveLength(1);
    expect(harness.publishedEvents[0]).toMatchObject({
      type: 'error',
      jobId: 'job-1',
      planId: 'plan-1',
      workerId: 'dead-letter',
      message: DEAD_LETTERED_PLAN_MESSAGE,
    });
  });

  // TP09 (R6, E8)
  test('TP09 an unreadable dead-letter entry is only logged: nothing written, nothing thrown', async () => {
    const harness = createPlanJobTestHarness();
    harness.repository.seedPlan('plan-1', 'queued');
    const onJobDeadLettered = createPlanDeadLetterHandler(harness.dependencies);

    await expect(
      onJobDeadLettered({ envelope: null, rawEntry: '{not json', errorMessage: 'bad JSON' })
    ).resolves.toBeUndefined();

    expect(harness.repository.row('plan-1')?.status).toBe('queued');
    expect(harness.publishedEvents).toEqual([]);
  });

  // TP09 (R6) — "never throws"
  test('TP09 the dead-letter handler never throws even when Postgres is down', async () => {
    const harness = createPlanJobTestHarness();
    harness.repository.seedPlan('plan-1', 'running');
    harness.repository.markFailedError = new Error('connect ECONNREFUSED');
    const onJobDeadLettered = createPlanDeadLetterHandler(harness.dependencies);

    await expect(
      onJobDeadLettered({
        envelope: envelope(),
        rawEntry: JSON.stringify(envelope()),
        errorMessage: 'connect ECONNREFUSED',
      })
    ).resolves.toBeUndefined();
  });

  // TP12 (R6, R7)
  test('TP12 a dead-lettered job whose plan already completed leaves it completed and sends no event', async () => {
    const harness = createPlanJobTestHarness();
    harness.repository.seedPlan('plan-1', 'completed');
    const onJobDeadLettered = createPlanDeadLetterHandler(harness.dependencies);

    await onJobDeadLettered({
      envelope: envelope(),
      rawEntry: JSON.stringify(envelope()),
      errorMessage: 'lease lost',
    });

    expect(harness.repository.row('plan-1')?.status).toBe('completed');
    expect(harness.repository.row('plan-1')?.errorMessage).toBeNull();
    expect(harness.publishedEvents).toEqual([]);
  });

  // TP13 (R6) — payload failed validation but the envelope itself is readable
  test('TP13 a dead-lettered envelope without a planId is only logged', async () => {
    const harness = createPlanJobTestHarness();
    harness.repository.seedPlan('plan-1', 'queued');
    const onJobDeadLettered = createPlanDeadLetterHandler(harness.dependencies);
    const brokenEnvelope = {
      ...envelope(),
      payload: { kind: 'plan.generate' },
    } as unknown as JobEnvelope<PlanGenerateJobPayload>;

    await expect(
      onJobDeadLettered({
        envelope: brokenEnvelope,
        rawEntry: JSON.stringify(brokenEnvelope),
        errorMessage: 'Invalid plan job payload',
      })
    ).resolves.toBeUndefined();

    expect(harness.repository.row('plan-1')?.status).toBe('queued');
    expect(harness.publishedEvents).toEqual([]);
  });

  // TP13 (R6) — a bad field other than planId still fails the plan so it does not stay queued
  test('TP13 a dead-lettered envelope with a planId but an invalid tech stack fails that plan', async () => {
    const harness = createPlanJobTestHarness();
    harness.repository.seedPlan('plan-1', 'queued');
    const onJobDeadLettered = createPlanDeadLetterHandler(harness.dependencies);
    const badStackEnvelope = envelope({
      techStack: 'vue',
    } as unknown as Partial<PlanGenerateJobPayload>);

    await onJobDeadLettered({
      envelope: badStackEnvelope,
      rawEntry: JSON.stringify(badStackEnvelope),
      errorMessage: 'Invalid plan job payload',
    });

    expect(harness.repository.row('plan-1')?.status).toBe('failed');
    expect(harness.repository.row('plan-1')?.errorMessage).toBe(DEAD_LETTERED_PLAN_MESSAGE);
    expect(harness.publishedEvents).toHaveLength(1);
  });
});

type CreatePlanJobConsumer = NonNullable<Parameters<typeof startPlanJobConsumer>[0]>;

/** Fake consumer factory: records the options each consumer was built with and its lifecycle. */
function createRecordingConsumerFactory(behaviour: { failFirstStart?: boolean } = {}) {
  const built: {
    options: JobConsumerOptions<PlanGenerateJobPayload>;
    started: boolean;
    stopped: boolean;
  }[] = [];
  const createConsumer: CreatePlanJobConsumer = (options) => {
    const record = { options, started: false, stopped: false };
    const isFirst = built.length === 0;
    built.push(record);
    const consumer = {
      async start() {
        if (behaviour.failFirstStart && isFirst) {
          throw new Error('XGROUP CREATE failed: connection refused');
        }
        record.started = true;
      },
      async stop() {
        // In-flight jobs finish before stop resolves.
        await Bun.sleep(20);
        record.stopped = true;
      },
    };
    return consumer;
  };
  return { built, createConsumer };
}

describe('startPlanJobConsumer / stopPlanJobConsumer', () => {
  afterEach(async () => {
    await stopPlanJobConsumer();
  });

  // TP10 (R1, R9)
  test('TP10 starting twice builds one consumer for the plan stream with the plan constants', async () => {
    const factory = createRecordingConsumerFactory();

    await startPlanJobConsumer(factory.createConsumer);
    await startPlanJobConsumer(factory.createConsumer);

    expect(factory.built).toHaveLength(1);
    const options = factory.built[0]!.options;
    expect(options).toMatchObject({
      streamKey: PLAN_JOBS_STREAM,
      groupName: PLAN_WORKERS_GROUP,
      workerNamePrefix: 'plan',
      concurrency: PLAN_WORKER_CONCURRENCY,
      maxAttempts: JOB_DEFAULT_MAX_ATTEMPTS,
      retryDelaysMs: JOB_RETRY_DELAYS_MS,
      leaseExtendIntervalMs: PLAN_JOB_LEASE_EXTEND_INTERVAL_MS,
      reclaimIdleAfterMs: PLAN_JOB_RECLAIM_IDLE_MS,
      blockTimeoutMs: PLAN_JOB_BLOCK_TIMEOUT_MS,
    });
    expect(options.streamKey).toBe('stream:jobs:plan');
    expect(options.groupName).toBe('plan-workers');
    expect(PLAN_WORKER_CONCURRENCY).toBe(2);
    // eslint-disable-next-line @typescript-eslint/unbound-method -- Compare callback identity without invoking the method.
    expect(options.parsePayload).toBe(parsePlanJobPayload);
    expect(factory.built[0]!.started).toBe(true);
  });

  // TP10 (R1) — the configured parser rejects a payload that is not a plan job
  test('TP10 the consumer validates payloads with the plan job schema', async () => {
    const factory = createRecordingConsumerFactory();

    await startPlanJobConsumer(factory.createConsumer);

    const options = factory.built[0]!.options;
    expect(options.parsePayload(payload)).toEqual(payload);
    expect(() => options.parsePayload({ kind: 'codegen.create' })).toThrow();
  });

  // TP10 (R9, E9)
  test('TP10 stopping waits for the consumer to finish its in-flight jobs', async () => {
    const factory = createRecordingConsumerFactory();
    await startPlanJobConsumer(factory.createConsumer);

    await stopPlanJobConsumer();

    expect(factory.built[0]!.stopped).toBe(true);
  });

  // TP10 (R9) — stop before start, or twice, is harmless
  test('TP10 stopping when nothing is running resolves', async () => {
    await expect(stopPlanJobConsumer()).resolves.toBeUndefined();
    await expect(stopPlanJobConsumer()).resolves.toBeUndefined();
  });

  // TP10 (R1, R9) — after a stop the worker can be started again
  test('TP10 starting after a stop builds a fresh consumer', async () => {
    const factory = createRecordingConsumerFactory();
    await startPlanJobConsumer(factory.createConsumer);
    await stopPlanJobConsumer();

    await startPlanJobConsumer(factory.createConsumer);

    expect(factory.built).toHaveLength(2);
    expect(factory.built[1]!.started).toBe(true);
  });

  // TP17 (R1)
  test('TP17 a consumer that fails to start is forgotten so the next start builds a new one', async () => {
    const factory = createRecordingConsumerFactory({ failFirstStart: true });

    await expect(startPlanJobConsumer(factory.createConsumer)).rejects.toThrow('XGROUP CREATE');
    await startPlanJobConsumer(factory.createConsumer);

    expect(factory.built).toHaveLength(2);
    expect(factory.built[1]!.started).toBe(true);
  });
});
