import type { LegacyListReader } from './migrate-legacy-queued-jobs';
import type { IntervalScheduler } from './schedule-maintenance-task';
import type { StaleCodegenRowsRepository } from './stale-codegen-rows.repository';
import type { PipelineLogger } from '../../durable-job-runtime/index';
import type {
  JobEventStreamWriter,
  RedisCommandClient,
  Clock,
} from '../../durable-job-runtime/queue/job-queue-types';

export type CodegenMaintenanceDependencies = {
  repository: StaleCodegenRowsRepository;
  eventWriter: JobEventStreamWriter;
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
