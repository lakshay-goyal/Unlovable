import type { LegacyListReader } from './migrate-legacy-queued-jobs';
import type { IntervalScheduler } from './schedule-maintenance-task';
import type { StalePlanRowsRepository } from './stale-plan-rows.repository';
import type { PipelineLogger } from '../../durable-job-runtime/index';
import type {
  JobQueueProducer,
  RedisCommandClient,
  Clock,
} from '../../durable-job-runtime/queue/job-queue-types';
import type { PlanStreamEvent } from '../../index';
import type { PlanGenerateJobPayload } from '../../projects';

export type PlanMaintenanceDependencies = {
  repository: StalePlanRowsRepository;
  planJobQueue: JobQueueProducer<PlanGenerateJobPayload>;
  publishPlanEvent(event: PlanStreamEvent): Promise<void>;
  commandClient: RedisCommandClient;
  listReader: LegacyListReader;
  clock: Clock;
  log: PipelineLogger;
  /** Tests pass a manual scheduler; production leaves it out (the global timers). */
  scheduler?: IntervalScheduler;
};

export type RunningMaintenance = {
  stop(): Promise<void>;
  getDeadLetterCounts(): Record<string, number>;
};
