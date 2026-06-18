import {
  createInvalidQueryPlan,
  logPlanProcess,
  type PlanWorkerJob,
} from '@repo/config/plans';

import { buildDesignPlan } from '../design';
import { extractPlanQueryMeaning, validatePlanQuery } from '../query-intelligence';
import { publishSafely } from './events';
import {
  markCompleted,
  markQueryMeaning,
  markQueryValidation,
  markRunning,
} from './repository';

const now = () => new Date().toISOString();

/**
 * Run a single plan job end to end: claim it, validate the query, extract
 * meaning (streaming deltas), and persist/publish the resulting plan.
 */
export async function processJob(job: PlanWorkerJob) {
  logPlanProcess('info', 'worker.job.start', {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
    userId: job.userId,
    techStack: job.techStack,
    mode: job.mode,
  });

  await markRunning(job);
  await publishSafely({
    type: 'claimed',
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
    message: 'Worker started generating the plan.',
    createdAt: now(),
  });

  const queryValidation = await validatePlanQuery({
    query: job.prompt,
    techStack: job.techStack,
    mode: job.mode,
  });

  await markQueryValidation(job, queryValidation);
  await publishSafely({
    type: 'query_validation',
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
    validation: queryValidation,
    createdAt: now(),
  });

  if (!queryValidation.isValid) {
    const invalidPlan = createInvalidQueryPlan();

    await markCompleted(job, invalidPlan);
    await publishSafely({
      type: 'completed',
      jobId: job.jobId,
      planId: job.planId,
      workerId: job.workerId,
      plan: invalidPlan,
      createdAt: now(),
    });
    logPlanProcess('info', 'worker.job.completed.invalid_query', {
      jobId: job.jobId,
      planId: job.planId,
      workerId: job.workerId,
    });
    return;
  }

  logPlanProcess('info', 'worker.meaning.stream.start', {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
  });

  const queryMeaning = await extractPlanQueryMeaning({
    query: job.prompt,
    techStack: job.techStack,
    mode: job.mode,
    validation: queryValidation,
    onEnhancedPromptDelta: async (delta) => {
      await publishSafely({
        type: 'query_meaning_delta',
        jobId: job.jobId,
        planId: job.planId,
        workerId: job.workerId,
        delta,
        createdAt: now(),
      });
    },
  });

  logPlanProcess('info', 'worker.meaning.stream.success', {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
    characters: queryMeaning.enhancedPrompt.length,
  });

  await markQueryMeaning(job, queryMeaning);
  await publishSafely({
    type: 'query_meaning',
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
    meaning: queryMeaning,
    createdAt: now(),
  });

  logPlanProcess('info', 'worker.design.start', {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
  });

  const plan = await buildDesignPlan({
    meaning: queryMeaning,
    techStack: job.techStack,
    mode: job.mode,
    callbacks: {
      onComponentsRetrieved: async (components) => {
        await publishSafely({
          type: 'components_retrieved',
          jobId: job.jobId,
          planId: job.planId,
          workerId: job.workerId,
          components,
          createdAt: now(),
        });
      },
      onDesignDocDelta: async (delta) => {
        await publishSafely({
          type: 'design_doc_delta',
          jobId: job.jobId,
          planId: job.planId,
          workerId: job.workerId,
          delta,
          createdAt: now(),
        });
      },
    },
  });

  await publishSafely({
    type: 'design_doc',
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
    design: {
      markdown: plan.designMarkdown ?? '',
      components: plan.components ?? [],
    },
    createdAt: now(),
  });

  logPlanProcess('info', 'worker.design.success', {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
    components: plan.components?.length ?? 0,
    designCharacters: plan.designMarkdown?.length ?? 0,
  });

  await markCompleted(job, plan);
  await publishSafely({
    type: 'completed',
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
    plan,
    createdAt: now(),
  });
  logPlanProcess('info', 'worker.job.completed', {
    jobId: job.jobId,
    planId: job.planId,
    workerId: job.workerId,
  });
}
