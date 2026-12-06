import { describe, expect, test } from 'bun:test';
import { runPlanJob } from 'plan-generation-worker/src/features/plans/worker/plan-job-processor.ts';

import { PermanentJobFailure } from '@repo/durable-job-runtime';
import { createInvalidQueryPlan } from '@repo/service-integrations/plans';
import { LlmFinishReasonError } from '@repo/shared-types/plan-generation-worker/features/plans/prompt-analysis/model-response-completion-checks';
import { LlmRequestTimeoutError } from '@repo/shared-types/plan-generation-worker/features/plans/prompt-analysis/openrouter-prompt-analysis-model';
import { PLAN_FAILURE_MESSAGES } from '@repo/utils/config/plan-generation';

import {
  createPlanJobTestHarness,
  eventTypes,
  GENERATED_PLAN,
  INVALID_QUERY_VALIDATION,
  makePlanWorkerJob,
  makeSucceedingStages,
  QUERY_MEANING,
  VALID_QUERY_VALIDATION,
} from './__tests__/plan-job-test-fixtures';

describe('runPlanJob', () => {
  // TP03 (R2)
  test('TP03 a valid plan streams every stage in order and ends completed', async () => {
    const harness = createPlanJobTestHarness();
    harness.repository.seedPlan('plan-1', 'queued');

    const outcome = await runPlanJob(makePlanWorkerJob(), harness.dependencies);

    expect(outcome).toBe('completed');
    expect(eventTypes(harness.publishedEvents)).toEqual([
      'claimed',
      'query_validation',
      'query_meaning',
      'design_doc',
      'completed',
    ]);
    const row = harness.repository.row('plan-1');
    expect(row?.status).toBe('completed');
    expect(row?.workerId).toBe('plan-worker-1');
    expect(row?.queryValidation).toEqual(VALID_QUERY_VALIDATION);
    expect(row?.queryMeaning).toEqual(QUERY_MEANING);
    expect(row?.generatedPlan).toEqual(GENERATED_PLAN);
  });

  // TP03 (R2) — events carry the job identity the client correlates on
  test('TP03 every published event names the job, plan and worker', async () => {
    const harness = createPlanJobTestHarness();
    harness.repository.seedPlan('plan-1', 'assigned');

    await runPlanJob(makePlanWorkerJob(), harness.dependencies);

    for (const event of harness.publishedEvents) {
      expect(event).toMatchObject({ jobId: 'job-1', planId: 'plan-1', workerId: 'plan-worker-1' });
    }
    const completed = harness.publishedEvents.at(-1);
    expect(completed).toMatchObject({ type: 'completed', plan: GENERATED_PLAN });
  });

  // TP03 (R2) — streaming deltas from the meaning and design stages still reach the client
  test('TP03 meaning and design deltas are published between their stage events', async () => {
    const harness = createPlanJobTestHarness(
      makeSucceedingStages({
        extractPlanQueryMeaning: async (input) => {
          await input.onEnhancedPromptDelta?.('Build a ');
          await input.onEnhancedPromptDelta?.('todo app');
          return QUERY_MEANING;
        },
        buildDesignPlan: async (input) => {
          await input.callbacks?.onComponentsRetrieved?.([]);
          await input.callbacks?.onDesignDocDelta?.('# Todo');
          return GENERATED_PLAN;
        },
      })
    );
    harness.repository.seedPlan('plan-1', 'queued');

    await runPlanJob(makePlanWorkerJob(), harness.dependencies);

    expect(eventTypes(harness.publishedEvents)).toEqual([
      'claimed',
      'query_validation',
      'query_meaning_delta',
      'query_meaning_delta',
      'query_meaning',
      'components_retrieved',
      'design_doc_delta',
      'design_doc',
      'completed',
    ]);
  });

  test('stores the full component source for codegen but publishes the plan without it', async () => {
    const component = {
      componentType: 'HeroSection',
      category: 'Components',
      title: 'Floating icons hero',
      source: 'Components/HeroSection/1.md',
      similarity: 0.8,
      impactWeight: 1,
      score: 0.8,
      priority: 1,
      excerpt: 'A hero',
      content: 'export function Hero() { return <section />; }',
    };
    const planWithSources = { ...GENERATED_PLAN, components: [component] };
    const harness = createPlanJobTestHarness(
      makeSucceedingStages({ buildDesignPlan: async () => planWithSources })
    );
    harness.repository.seedPlan('plan-1', 'queued');

    await runPlanJob(makePlanWorkerJob(), harness.dependencies);

    expect(harness.repository.row('plan-1')?.generatedPlan).toEqual(planWithSources);
    const designDoc = harness.publishedEvents.find((event) => event.type === 'design_doc');
    const completed = harness.publishedEvents.find((event) => event.type === 'completed');
    const strippedComponent = { ...component, content: '' };
    expect(designDoc).toMatchObject({ design: { components: [strippedComponent] } });
    expect(completed).toMatchObject({ plan: { components: [strippedComponent] } });
  });

  // TP03 (R2) — invalid query path (spec change 6, processor.ts:50-68)
  test('TP03 an invalid query completes with the invalid-query plan and skips meaning and design', async () => {
    const harness = createPlanJobTestHarness(
      makeSucceedingStages({ validatePlanQuery: async () => INVALID_QUERY_VALIDATION })
    );
    harness.repository.seedPlan('plan-1', 'queued');

    const outcome = await runPlanJob(makePlanWorkerJob(), harness.dependencies);

    expect(outcome).toBe('completed_invalid_query');
    expect(eventTypes(harness.publishedEvents)).toEqual([
      'claimed',
      'query_validation',
      'completed',
    ]);
    const row = harness.repository.row('plan-1');
    expect(row?.status).toBe('completed');
    expect(row?.generatedPlan).toEqual(createInvalidQueryPlan());
    expect(row?.queryMeaning).toBeNull();
  });

  // TP03 (R2, E1) — the earlier attempt crashed mid-job, so the row is still `running`
  test('TP03 a redelivered job whose plan is still running runs again and completes', async () => {
    const harness = createPlanJobTestHarness();
    harness.repository.seedPlan('plan-1', 'running');

    const outcome = await runPlanJob(
      makePlanWorkerJob({ workerId: 'plan-worker-2' }),
      harness.dependencies
    );

    expect(outcome).toBe('completed');
    expect(harness.repository.row('plan-1')?.status).toBe('completed');
    expect(harness.repository.row('plan-1')?.workerId).toBe('plan-worker-2');
  });

  // TP04 (R3, E2)
  test('TP04 a replayed job for an already completed plan is skipped with no events', async () => {
    const harness = createPlanJobTestHarness();
    harness.repository.seedPlan('plan-1', 'completed');

    const outcome = await runPlanJob(makePlanWorkerJob(), harness.dependencies);

    expect(outcome).toBe('replay_skipped');
    expect(harness.publishedEvents).toEqual([]);
    expect(harness.repository.row('plan-1')?.status).toBe('completed');
    expect(harness.repository.row('plan-1')?.generatedPlan).toBeNull();
  });

  // TP04 (R3, E2)
  test('TP04 a replayed job for an already failed plan is skipped and runs no stage', async () => {
    let stageRuns = 0;
    const harness = createPlanJobTestHarness(
      makeSucceedingStages({
        validatePlanQuery: async () => {
          stageRuns += 1;
          return VALID_QUERY_VALIDATION;
        },
      })
    );
    harness.repository.seedPlan('plan-1', 'failed');

    const outcome = await runPlanJob(makePlanWorkerJob(), harness.dependencies);

    expect(outcome).toBe('replay_skipped');
    expect(stageRuns).toBe(0);
    expect(harness.publishedEvents).toEqual([]);
    expect(harness.repository.row('plan-1')?.status).toBe('failed');
  });

  // TP05 (R4, E4)
  test('TP05 a meaning stage timeout fails the plan with the timeout message and publishes one error event', async () => {
    const harness = createPlanJobTestHarness(
      makeSucceedingStages({
        extractPlanQueryMeaning: async () => {
          throw new LlmRequestTimeoutError(30_000);
        },
      })
    );
    harness.repository.seedPlan('plan-1', 'queued');

    const outcome = await runPlanJob(makePlanWorkerJob(), harness.dependencies);

    expect(outcome).toBe('failed');
    expect(eventTypes(harness.publishedEvents)).toEqual(['claimed', 'query_validation', 'error']);
    expect(harness.publishedEvents.at(-1)).toMatchObject({
      type: 'error',
      jobId: 'job-1',
      planId: 'plan-1',
      workerId: 'plan-worker-1',
      message: PLAN_FAILURE_MESSAGES.timeout,
    });
    const row = harness.repository.row('plan-1');
    expect(row?.status).toBe('failed');
    expect(row?.errorMessage).toBe(PLAN_FAILURE_MESSAGES.timeout);
  });

  test('never shows the user a raw schema error when a stage rejects long model output', async () => {
    const zodIssues = JSON.stringify([
      {
        origin: 'array',
        code: 'too_big',
        maximum: 8,
        inclusive: true,
        path: ['constraints'],
        message: 'Too big: expected array to have <=8 items',
      },
    ]);
    const harness = createPlanJobTestHarness(
      makeSucceedingStages({
        extractPlanQueryMeaning: async () => {
          throw new Error(zodIssues);
        },
      })
    );
    harness.repository.seedPlan('plan-1', 'queued');

    const outcome = await runPlanJob(makePlanWorkerJob(), harness.dependencies);

    expect(outcome).toBe('failed');
    expect(harness.publishedEvents.at(-1)).toMatchObject({
      type: 'error',
      message: PLAN_FAILURE_MESSAGES.generic,
    });
    expect(harness.repository.row('plan-1')?.errorMessage).toBe(PLAN_FAILURE_MESSAGES.generic);
  });

  test('tells the user the answer was cut short when the model hits its token limit', async () => {
    const harness = createPlanJobTestHarness(
      makeSucceedingStages({
        buildDesignPlan: async () => {
          throw new LlmFinishReasonError('length');
        },
      })
    );
    harness.repository.seedPlan('plan-1', 'queued');

    await runPlanJob(makePlanWorkerJob(), harness.dependencies);

    expect(harness.publishedEvents.at(-1)).toMatchObject({
      type: 'error',
      message: PLAN_FAILURE_MESSAGES.cutOff,
    });
  });

  test('tells the user to rephrase when the provider content-filters the reply', async () => {
    const harness = createPlanJobTestHarness(
      makeSucceedingStages({
        validatePlanQuery: async () => {
          throw new LlmFinishReasonError('content_filter');
        },
      })
    );
    harness.repository.seedPlan('plan-1', 'queued');

    await runPlanJob(makePlanWorkerJob(), harness.dependencies);

    expect(harness.publishedEvents.at(-1)).toMatchObject({
      type: 'error',
      message: PLAN_FAILURE_MESSAGES.blocked,
    });
  });

  // TP05 (R4) — validation and design stage errors take the same path
  test('TP05 validation and design stage errors also end as failed without throwing', async () => {
    for (const failingStage of ['validatePlanQuery', 'buildDesignPlan'] as const) {
      const harness = createPlanJobTestHarness(
        makeSucceedingStages({
          [failingStage]: async () => {
            throw new Error(`${failingStage} broke`);
          },
        })
      );
      harness.repository.seedPlan('plan-1', 'queued');

      const outcome = await runPlanJob(makePlanWorkerJob(), harness.dependencies);

      expect(outcome).toBe('failed');
      expect(eventTypes(harness.publishedEvents).filter((type) => type === 'error')).toHaveLength(
        1
      );
      expect(harness.publishedEvents.at(-1)).toMatchObject({
        type: 'error',
        message: PLAN_FAILURE_MESSAGES.generic,
      });
      expect(harness.repository.row('plan-1')?.status).toBe('failed');
    }
  });

  // TP05 (R4) — a non-Error throw still gets a user-facing message (runtime.ts:16 fallback)
  test('TP05 a stage that throws a non-Error value fails with the generic message', async () => {
    const harness = createPlanJobTestHarness(
      makeSucceedingStages({
        buildDesignPlan: async () => {
          // eslint-disable-next-line @typescript-eslint/only-throw-error -- Exercise the non-Error failure fallback.
          throw 'boom';
        },
      })
    );
    harness.repository.seedPlan('plan-1', 'queued');

    const outcome = await runPlanJob(makePlanWorkerJob(), harness.dependencies);

    expect(outcome).toBe('failed');
    expect(harness.publishedEvents.at(-1)).toMatchObject({
      type: 'error',
      message: PLAN_FAILURE_MESSAGES.generic,
    });
    expect(harness.repository.row('plan-1')?.errorMessage).toBe(PLAN_FAILURE_MESSAGES.generic);
  });

  // TP05 (R4) — recordPlanJobFailure keeps going when Postgres is down (runtime.ts:25-34)
  test('TP05 when marking the plan failed also fails, the error event is still published', async () => {
    const harness = createPlanJobTestHarness(
      makeSucceedingStages({
        extractPlanQueryMeaning: async () => {
          throw new Error('meaning failed');
        },
      })
    );
    harness.repository.seedPlan('plan-1', 'queued');
    harness.repository.markFailedError = new Error('connection refused');

    const outcome = await runPlanJob(makePlanWorkerJob(), harness.dependencies);

    expect(outcome).toBe('failed');
    expect(harness.publishedEvents.at(-1)).toMatchObject({
      type: 'error',
      message: PLAN_FAILURE_MESSAGES.generic,
    });
  });

  // TP06 (R5, E5)
  test('TP06 a claim that fails because Postgres is down rejects so the queue retries, with no events', async () => {
    const harness = createPlanJobTestHarness();
    harness.repository.seedPlan('plan-1', 'queued');
    const databaseDown = new Error('connect ECONNREFUSED 127.0.0.1:5432');
    harness.repository.claimError = databaseDown;

    await expect(runPlanJob(makePlanWorkerJob(), harness.dependencies)).rejects.toBe(databaseDown);
    expect(harness.publishedEvents).toEqual([]);
    expect(harness.repository.row('plan-1')?.status).toBe('queued');
  });

  // TP07 (R7, E6)
  test('TP07 a plan failed by someone else mid-job stops quietly with no completed event', async () => {
    const harness = createPlanJobTestHarness();
    harness.repository.seedPlan('plan-1', 'queued');
    harness.dependencies.stages = makeSucceedingStages({
      extractPlanQueryMeaning: async () => {
        // The stale-plan reaper (spec 16) fails the row while the meaning stage runs.
        harness.repository.forceStatus('plan-1', 'failed');
        return QUERY_MEANING;
      },
    });

    const outcome = await runPlanJob(makePlanWorkerJob(), harness.dependencies);

    expect(outcome).toBe('failed');
    expect(eventTypes(harness.publishedEvents)).toEqual(['claimed', 'query_validation']);
    const row = harness.repository.row('plan-1');
    expect(row?.status).toBe('failed');
    expect(row?.queryMeaning).toBeNull();
    expect(row?.generatedPlan).toBeNull();
  });

  // TP07 (R7, E6) — the row stops being running before the final save
  test('TP07 a plan failed by someone else during design is not overwritten with completed', async () => {
    const harness = createPlanJobTestHarness();
    harness.repository.seedPlan('plan-1', 'queued');
    harness.dependencies.stages = makeSucceedingStages({
      buildDesignPlan: async () => {
        harness.repository.forceStatus('plan-1', 'failed');
        return GENERATED_PLAN;
      },
    });

    const outcome = await runPlanJob(makePlanWorkerJob(), harness.dependencies);

    expect(outcome).toBe('failed');
    expect(eventTypes(harness.publishedEvents)).not.toContain('completed');
    expect(eventTypes(harness.publishedEvents)).not.toContain('error');
    expect(harness.repository.row('plan-1')?.status).toBe('failed');
    expect(harness.repository.row('plan-1')?.generatedPlan).toBeNull();
  });

  // TP08 (R2, E3) — processor half: a deleted plan is a permanent failure, not a retry
  test('TP08 a job whose plan row no longer exists raises PermanentJobFailure with no events', async () => {
    const harness = createPlanJobTestHarness();

    const run = runPlanJob(makePlanWorkerJob({ planId: 'deleted-plan' }), harness.dependencies);

    await expect(run).rejects.toBeInstanceOf(PermanentJobFailure);
    await expect(run).rejects.toThrow('Plan deleted-plan does not exist.');
    expect(harness.publishedEvents).toEqual([]);
  });

  // TP12 (R4, R7) — the reaper already failed the row and published its own error
  test('TP12 a stage error on a plan someone else already failed sends no second error event', async () => {
    const harness = createPlanJobTestHarness();
    harness.repository.seedPlan('plan-1', 'queued');
    harness.dependencies.stages = makeSucceedingStages({
      extractPlanQueryMeaning: async () => {
        harness.repository.forceStatus('plan-1', 'failed');
        throw new Error('meaning failed after the reaper ran');
      },
    });

    const outcome = await runPlanJob(makePlanWorkerJob(), harness.dependencies);

    expect(outcome).toBe('failed');
    expect(eventTypes(harness.publishedEvents)).toEqual(['claimed', 'query_validation']);
    expect(harness.repository.row('plan-1')?.errorMessage).toBeNull();
  });

  // TP14 (R4) — Postgres drops after the claim: the completed save and the failed mark both throw
  test('TP14 a save that throws mid-job ends as failed with one error event and no throw', async () => {
    const harness = createPlanJobTestHarness();
    harness.repository.seedPlan('plan-1', 'queued');
    harness.repository.markCompletedError = new Error('Connection terminated unexpectedly');
    harness.repository.markFailedError = new Error('Connection terminated unexpectedly');

    const outcome = await runPlanJob(makePlanWorkerJob(), harness.dependencies);

    expect(outcome).toBe('failed');
    const types = eventTypes(harness.publishedEvents);
    expect(types).not.toContain('completed');
    expect(types.filter((type) => type === 'error')).toHaveLength(1);
    expect(harness.publishedEvents.at(-1)).toMatchObject({
      type: 'error',
      message: PLAN_FAILURE_MESSAGES.generic,
    });
  });
});
