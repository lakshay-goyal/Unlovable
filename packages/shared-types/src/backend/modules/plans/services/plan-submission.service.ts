import type { JobQueueProducer } from '../../../../durable-job-runtime/queue/job-queue-types';
import type { PlanGenerateJobPayload, PlanStreamEvent, StreamMetadata } from '../../../../index';
import type { PlanRepository, PlanRow } from '../repositories/plans.repository';

export type PlanSubmissionResult = {
  plan: PlanRow;
  jobId: string;
  planId: string;
  stream: StreamMetadata;
};

export type PlanSubmissionDependencies = {
  planRepository: PlanRepository;
  planJobQueue: JobQueueProducer<PlanGenerateJobPayload>;
  /** Publishes on the plans:events pub/sub channel; may throw (the service logs and continues). */
  publishPlanEvent(event: PlanStreamEvent): Promise<void>;
};
