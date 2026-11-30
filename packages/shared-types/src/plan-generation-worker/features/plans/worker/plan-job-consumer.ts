import type {
  JobEnvelope,
  JobConsumerOptions,
} from '../../../../durable-job-runtime/queue/job-queue-types';
import type { PlanGenerateJobPayload } from '../../../../projects';

/**
 * Reads plan jobs from the durable stream `stream:jobs:plan`. The stream keeps a job pending until
 * its handler finishes, retries thrown jobs with back-off, and dead-letters a job after
 * `JOB_DEFAULT_MAX_ATTEMPTS`, so a crash or deploy mid-job no longer loses it.
 */
export type PlanJobEnvelope = JobEnvelope<PlanGenerateJobPayload>;

export type PlanJobConsumer = { start(): Promise<void>; stop(): Promise<void> };

export type CreatePlanJobConsumer = (
  options: JobConsumerOptions<PlanGenerateJobPayload>
) => PlanJobConsumer;
