import type { LegacyListReader } from './legacy-list-drain';
import type { IntervalScheduler } from './run-every';
import type { StalePlanRowsRepository } from './stale-plan-rows.repository';
import type { PlanStreamEvent } from '../../index';
import type { PipelineLogger } from '../../pipeline-runtime/index';
import type {
  JobQueueProducer,
  RedisCommandClient,
  Clock,
} from '../../pipeline-runtime/job-queue-types';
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
