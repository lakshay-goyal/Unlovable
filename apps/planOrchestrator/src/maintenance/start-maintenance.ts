/**
 * Starts the plan orchestrator's maintenance work, called once from `index.ts`.
 *
 * Step 1 moves items left in the legacy Redis lists onto the durable plan job
 * stream, Step 2 starts the stale-plan reaper (every 60 s), Step 3 starts the
 * dead-letter monitor (every 5 min, first check right away). Returns `stop()`
 * for shutdown and the latest dead-letter counts for `GET /health`.
 */

import {
  JOB_DEDUPLICATE_SECONDS,
  PLAN_EVENTS_CHANNEL,
  PLAN_JOBS_STREAM,
} from '@repo/config/constants';
import { logPlanProcess, type PlanStreamEvent } from '@repo/config/plans';
import { redisJsonClient } from '@repo/config/redis';
import {
  RedisStreamJobQueue,
  createRedisCommandClient,
  systemClock,
  type Clock,
  type JobQueueProducer,
  type PipelineLogger,
  type RedisCommandClient,
} from '@repo/pipeline-runtime';
import type { PlanGenerateJobPayload } from '@repo/types';

import {
  DEAD_LETTER_MONITOR_INTERVAL_MS,
  PLAN_REAPER_INTERVAL_MS,
  WATCHED_DEAD_LETTER_STREAMS,
  redisUrl,
} from '../config';
import { DeadLetterMonitor } from './dead-letter-monitor';
import { drainLegacyPlanLists, type LegacyListReader } from './legacy-list-drain';
import { runEvery, type IntervalScheduler } from './run-every';
import { StalePlanReaper } from './stale-plan-reaper';
import {
  PostgresStalePlanRowsRepository,
  type StalePlanRowsRepository,
} from './stale-plan-rows.repository';

const SERVICE_NAME = 'orchestrator';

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

function createProductionDependencies(): PlanMaintenanceDependencies {
  const redisClient = redisJsonClient(redisUrl);
  return {
    repository: new PostgresStalePlanRowsRepository(),
    planJobQueue: new RedisStreamJobQueue<PlanGenerateJobPayload>({
      redisUrl,
      streamKey: PLAN_JOBS_STREAM,
      defaultDeduplicateForSeconds: JOB_DEDUPLICATE_SECONDS,
    }),
    // The reaper's plan errors use the same pub/sub channel the plan worker publishes on.
    publishPlanEvent: async (event) => {
      await redisClient.publishJson<PlanStreamEvent>(PLAN_EVENTS_CHANNEL, event);
    },
    commandClient: createRedisCommandClient(redisUrl),
    listReader: redisClient,
    clock: systemClock,
    log: logPlanProcess,
  };
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function startPlanMaintenance(
  dependencies: PlanMaintenanceDependencies = createProductionDependencies()
): Promise<RunningMaintenance> {
  const { log } = dependencies;

  // Step 1: drain the legacy lists once. Boot continues even if the drain throws.
  try {
    await drainLegacyPlanLists(dependencies);
  } catch (error) {
    log('error', `${SERVICE_NAME}.legacy_drain.failed`, { error: describeError(error) });
  }

  // Step 2: the reaper fails stuck plans every minute.
  const reaper = new StalePlanReaper(dependencies);
  const reaperLoop = runEvery({
    intervalMs: PLAN_REAPER_INTERVAL_MS,
    runOnce: async () => {
      await reaper.runOneReaperPass();
    },
    onError: (error) => {
      log('error', `${SERVICE_NAME}.reaper.pass_failed`, { error: describeError(error) });
    },
    scheduler: dependencies.scheduler,
  });

  // Step 3: the dead-letter monitor counts dead jobs; the first check runs right away.
  const monitor = new DeadLetterMonitor({
    commandClient: dependencies.commandClient,
    streamKeys: WATCHED_DEAD_LETTER_STREAMS,
    log,
    serviceName: SERVICE_NAME,
  });
  const checkDeadLetterCountsOnce = async (): Promise<void> => {
    await monitor.checkDeadLetterCounts();
  };
  const reportMonitorError = (error: unknown): void => {
    log('error', `${SERVICE_NAME}.dead_letters.pass_failed`, { error: describeError(error) });
  };
  try {
    await checkDeadLetterCountsOnce();
  } catch (error) {
    reportMonitorError(error);
  }
  const monitorLoop = runEvery({
    intervalMs: DEAD_LETTER_MONITOR_INTERVAL_MS,
    runOnce: checkDeadLetterCountsOnce,
    onError: reportMonitorError,
    scheduler: dependencies.scheduler,
  });

  return {
    async stop() {
      // Both loops stop together; each waits for its own running pass.
      await Promise.all([reaperLoop.stop(), monitorLoop.stop()]);
    },
    getDeadLetterCounts: () => monitor.getLatestCounts(),
  };
}
