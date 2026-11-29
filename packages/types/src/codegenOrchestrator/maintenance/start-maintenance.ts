import type { LegacyListReader } from './legacy-list-drain';
import type { IntervalScheduler } from './run-every';
import type { StaleCodegenRowsRepository } from './stale-codegen-rows.repository';
import type { PipelineLogger } from '../../pipeline-runtime/index';
import type {
  JobEventStreamWriter,
  RedisCommandClient,
  Clock,
} from '../../pipeline-runtime/job-queue-types';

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
