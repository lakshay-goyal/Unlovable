// One plan job end to end: claim the row, run validate → meaning → design, publish an event after
// each step. Called by `plan-job-consumer.ts` for each envelope the durable stream delivers;
// collaborators (repository, publisher, stages, clock) are injected so tests pass fakes.
import {
  createInvalidQueryPlan,
  logPlanProcess,
  withoutComponentSources,
  type PlanStreamEvent,
  type PlanWorkerJob,
} from '@repo/config/plans';
import { PermanentJobFailure } from '@repo/pipeline-runtime';

import type { buildDesignPlan } from '../design';
import type { extractPlanQueryMeaning, validatePlanQuery } from '../query-intelligence';
import { recordPlanJobFailure } from './plan-job-failure';
import type { Clock } from '@repo/types/pipeline-runtime/job-queue-types';
import type { PlanJobRepository } from '@repo/types/planGeneration/features/plans/worker/plan-job-repository';
import type { PlanJobOutcome } from '@repo/types/planGeneration/features/plans/worker/plan-job-processor';

export type PlanStageFunctions = {
  validatePlanQuery: typeof validatePlanQuery;
  extractPlanQueryMeaning: typeof extractPlanQueryMeaning;
  buildDesignPlan: typeof buildDesignPlan;
};

export type PlanJobDependencies = {
  repository: PlanJobRepository;
  /** Production: `publishSafely` from `events.ts`. */
  publishEvent(event: PlanStreamEvent): Promise<void>;
  stages: PlanStageFunctions;
  clock: Clock;
};

/** Loads the real collaborators on first use so importing this module opens no database or Redis. */
export async function loadProductionPlanJobDependencies(): Promise<PlanJobDependencies> {
  const { productionPlanJobDependencies } = await import('./plan-job-dependencies');
  return productionPlanJobDependencies;
}

/**
 * Run one plan job end to end: claim the plan, validate the query, extract its meaning, build the
 * design, and publish an event after each step. Stage errors end the job as `failed`; only a
 * failed claim (database down, nothing streamed yet) is thrown so the durable queue retries it.
 */
export async function runPlanJob(
  job: PlanWorkerJob,
  dependencies?: PlanJobDependencies
): Promise<PlanJobOutcome> {
  const resolvedDependencies = dependencies ?? (await loadProductionPlanJobDependencies());
  const { repository, publishEvent, stages, clock } = resolvedDependencies;
  const identity = { jobId: job.jobId, planId: job.planId, workerId: job.workerId };
  const now = () => clock.now().toISOString();

  logPlanProcess('info', 'worker.job.start', {
    ...identity,
    userId: job.userId,
    techStack: job.techStack,
    mode: job.mode,
  });

  // Step 1: claim the plan. A database error here propagates so the queue retries the job.
  const claim = await repository.markPlanAsRunningIfStillWaiting(job);
  if (claim === 'already_finished') {
    logPlanProcess('info', 'worker.job.replay_skipped', identity);
    return 'replay_skipped';
  }
  if (claim === 'missing') {
    throw new PermanentJobFailure(`Plan ${job.planId} does not exist.`);
  }

  // Step 2: tell the client a worker picked the plan up.
  await publishEvent({
    type: 'claimed',
    ...identity,
    message: 'Worker started generating the plan.',
    createdAt: now(),
  });

  const stopBecauseRowIsNoLongerRunning = (): PlanJobOutcome => {
    // Someone else (e.g. the stale-plan reaper) finished the row and published its own event.
    logPlanProcess('warn', 'worker.job.row_no_longer_running', identity);
    return 'failed';
  };

  try {
    // Step 3: validate the query.
    const validation = await stages.validatePlanQuery({
      query: job.prompt,
      techStack: job.techStack,
      mode: job.mode,
    });
    if (!(await repository.saveQueryValidationWhileRunning(job, validation))) {
      return stopBecauseRowIsNoLongerRunning();
    }
    await publishEvent({ type: 'query_validation', ...identity, validation, createdAt: now() });

    // Step 4: an invalid query completes right away with the invalid-query plan.
    if (!validation.isValid) {
      const invalidPlan = createInvalidQueryPlan();
      if (!(await repository.markPlanAsCompletedWhileRunning(job, invalidPlan))) {
        return stopBecauseRowIsNoLongerRunning();
      }
      await publishEvent({ type: 'completed', ...identity, plan: invalidPlan, createdAt: now() });
      logPlanProcess('info', 'worker.job.completed.invalid_query', identity);
      return 'completed_invalid_query';
    }

    // Step 5: extract the query meaning, streaming the enhanced prompt as it arrives.
    logPlanProcess('info', 'worker.meaning.stream.start', identity);
    const meaning = await stages.extractPlanQueryMeaning({
      query: job.prompt,
      techStack: job.techStack,
      mode: job.mode,
      validation,
      onEnhancedPromptDelta: async (delta) => {
        await publishEvent({ type: 'query_meaning_delta', ...identity, delta, createdAt: now() });
      },
    });
    logPlanProcess('info', 'worker.meaning.stream.success', {
      ...identity,
      characters: meaning.enhancedPrompt.length,
    });
    if (!(await repository.saveQueryMeaningWhileRunning(job, meaning))) {
      return stopBecauseRowIsNoLongerRunning();
    }
    await publishEvent({ type: 'query_meaning', ...identity, meaning, createdAt: now() });

    // Step 6: build the design document, streaming retrieved components and design deltas.
    logPlanProcess('info', 'worker.design.start', identity);
    const plan = await stages.buildDesignPlan({
      meaning,
      techStack: job.techStack,
      mode: job.mode,
      callbacks: {
        onComponentsRetrieved: async (components) => {
          await publishEvent({
            type: 'components_retrieved',
            ...identity,
            components,
            createdAt: now(),
          });
        },
        onDesignDocDelta: async (delta) => {
          await publishEvent({ type: 'design_doc_delta', ...identity, delta, createdAt: now() });
        },
      },
    });
    // Events reach the browser, so they carry the plan without component source; the stored plan
    // keeps the source because the codegen job is built from it.
    const publicPlan = withoutComponentSources(plan);
    await publishEvent({
      type: 'design_doc',
      ...identity,
      design: {
        markdown: publicPlan.designMarkdown ?? '',
        components: publicPlan.components ?? [],
      },
      createdAt: now(),
    });
    logPlanProcess('info', 'worker.design.success', {
      ...identity,
      components: plan.components?.length ?? 0,
      designCharacters: plan.designMarkdown?.length ?? 0,
    });

    // Step 7: store the finished plan and tell the client.
    if (!(await repository.markPlanAsCompletedWhileRunning(job, plan))) {
      return stopBecauseRowIsNoLongerRunning();
    }
    await publishEvent({ type: 'completed', ...identity, plan: publicPlan, createdAt: now() });
    logPlanProcess('info', 'worker.job.completed', identity);
    return 'completed';
  } catch (error) {
    // No retry here: deltas already reached the client, so a queue retry would replay half a plan.
    // The user resubmits instead. Retries belong to the durable queue, and only for the claim.
    const message = error instanceof Error ? error.message : 'Plan generation failed.';
    await recordPlanJobFailure({ job, message, dependencies: resolvedDependencies });
    return 'failed';
  }
}
