import { afterEach, describe, expect, test } from 'bun:test';

import type { PlanGenerateJobPayload } from '@repo/types';

import { DEAD_LETTERED_PLAN_MESSAGE } from 'plangeneration/src/features/plans/config.ts';
import { createPlanJobTestHarness } from './__tests__/plan-job-test-fixtures';
import {
  startPlanJobConsumer,
  stopPlanJobConsumer,
} from 'plangeneration/src/features/plans/worker/plan-job-consumer.ts';
import type { JobConsumerOptions, JobEnvelope } from '@repo/types/pipeline-runtime/job-queue-types';

// Review 15 F1: the dead-letter callback the consumer is built with must never throw (spec R6),
// even when loading the production dependencies fails (missing DATABASE_URL, import error).

type CreatePlanJobConsumer = NonNullable<Parameters<typeof startPlanJobConsumer>[0]>;
type PlanJobConsumer = ReturnType<CreatePlanJobConsumer>;

const deadLetteredEnvelope: JobEnvelope<PlanGenerateJobPayload> = {
  jobId: 'job-1',
  attempt: 3,
  enqueuedAt: '2026-11-28T09:00:00.000Z',
  availableAt: '2026-11-28T09:00:00.000Z',
  traceId: 'trace-1',
  payload: {
    kind: 'plan.generate',
    planId: 'plan-1',
    userId: 'user-1',
    prompt: 'Build a todo app',
    techStack: 'reactjs',
    mode: 'build',
    createdAt: '2026-11-28T09:00:00.000Z',
  },
};

/** Fake consumer factory that keeps the options so a test can call the configured callbacks. */
function createCapturingConsumerFactory() {
  const built: JobConsumerOptions<PlanGenerateJobPayload>[] = [];
  const createConsumer: CreatePlanJobConsumer = (options) => {
    built.push(options);
    const consumer = { async start() {}, async stop() {} };
    return consumer as unknown as PlanJobConsumer;
  };
  return { built, createConsumer };
}

describe('startPlanJobConsumer dead-letter callback', () => {
  afterEach(async () => {
    await stopPlanJobConsumer();
  });

  test('a dead-lettered job is only logged, not thrown, when the worker dependencies cannot load', async () => {
    // Arrange
    const factory = createCapturingConsumerFactory();
    const loadDependencies = async () => {
      throw new Error('DATABASE_URL is required');
    };
    await startPlanJobConsumer(factory.createConsumer, loadDependencies);
    const options = factory.built[0]!;

    // Act
    const deadLettering = options.onJobDeadLettered({
      envelope: deadLetteredEnvelope,
      rawEntry: JSON.stringify(deadLetteredEnvelope),
      errorMessage: 'DATABASE_URL is required',
    });

    // Assert
    await expect(deadLettering).resolves.toBeUndefined();
  });

  test('a dead-lettered job fails its plan through the dependencies the consumer was started with', async () => {
    // Arrange
    const harness = createPlanJobTestHarness();
    harness.repository.seedPlan('plan-1', 'running');
    const factory = createCapturingConsumerFactory();
    await startPlanJobConsumer(factory.createConsumer, async () => harness.dependencies);
    const options = factory.built[0]!;

    // Act
    await options.onJobDeadLettered({
      envelope: deadLetteredEnvelope,
      rawEntry: JSON.stringify(deadLetteredEnvelope),
      errorMessage: 'connect ECONNREFUSED',
    });

    // Assert
    expect(harness.repository.row('plan-1')?.status).toBe('failed');
    expect(harness.repository.row('plan-1')?.errorMessage).toBe(DEAD_LETTERED_PLAN_MESSAGE);
    expect(harness.publishedEvents).toHaveLength(1);
  });

  test('starting the consumer does not load the worker dependencies', async () => {
    // Arrange
    const factory = createCapturingConsumerFactory();
    let loads = 0;
    const loadDependencies = async () => {
      loads += 1;
      return createPlanJobTestHarness().dependencies;
    };

    // Act
    await startPlanJobConsumer(factory.createConsumer, loadDependencies);

    // Assert — lazy loading: no database connection is opened at start.
    expect(loads).toBe(0);
  });
});
