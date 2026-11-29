import { db } from '@repo/db';
import { systemClock } from '@repo/pipeline-runtime';

import { buildDesignPlan } from '../design';
import { extractPlanQueryMeaning, validatePlanQuery } from '../query-intelligence';

import { publishSafely } from './events';
import { PostgresPlanJobRepository } from './plan-job-repository';

import type { PlanJobDependencies } from './plan-job-processor';

/**
 * The real collaborators of a plan job: Postgres, Redis pub/sub, the LLM stages and the system
 * clock. Kept in its own module and loaded on first use, so importing the processor or consumer
 * (in a test) does not open the database or Redis.
 */
export const productionPlanJobDependencies: PlanJobDependencies = {
  repository: new PostgresPlanJobRepository(db),
  publishEvent: publishSafely,
  stages: { validatePlanQuery, extractPlanQueryMeaning, buildDesignPlan },
  clock: systemClock,
};
