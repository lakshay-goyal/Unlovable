/**
 * Starts the codegen orchestrator's maintenance work, called once from `index.ts`.
 *
 * Step 1 drains the legacy Redis lists left over from the old router, Step 2
 * starts the stale-row reaper (every 60 s), Step 3 starts the dead-letter
 * monitor (every 5 min, first check right away). Returns `stop()` for shutdown
 * and the latest dead-letter counts for `GET /health`.
 */

/**
 * Starts the codegen orchestrator's maintenance work, called once from `index.ts`.
 *
 * Step 1 drains the legacy Redis lists left over from the old router, Step 2
 * starts the stale-row reaper (every 60 s), Step 3 starts the dead-letter
 * monitor (every 5 min, first check right away). Returns `stop()` for shutdown
 * and the latest dead-letter counts for `GET /health`.
 */
/**
 * Starts the codegen orchestrator's maintenance work, called once from `index.ts`.
 *
 * Step 1 drains the legacy Redis lists left over from the old router, Step 2
 * starts the stale-row reaper (every 60 s), Step 3 starts the dead-letter
 * monitor (every 5 min, first check right away). Returns `stop()` for shutdown
 * and the latest dead-letter counts for `GET /health`.
 */
/**
 * Starts the codegen orchestrator's maintenance work, called once from `index.ts`.
 *
 * Step 1 drains the legacy Redis lists left over from the old router, Step 2
 * starts the stale-row reaper (every 60 s), Step 3 starts the dead-letter
 * monitor (every 5 min, first check right away). Returns `stop()` for shutdown
 * and the latest dead-letter counts for `GET /health`.
 */
import {
  createJobEventStreamWriter,
  createRedisCommandClient,
  systemClock,
} from '@repo/durable-job-runtime';
import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { createRedisJsonClient } from '@repo/service-integrations/redis';

import {
  CODEGEN_REAPER_INTERVAL_MS,
  DEAD_LETTER_MONITOR_INTERVAL_MS,
  WATCHED_DEAD_LETTER_STREAMS,
  redisUrl,
} from '../generation-events-gateway-config';

import { DeadLetterQueueMonitor } from './dead-letter-monitor';
import { drainLegacyCodegenLists } from './migrate-legacy-queued-jobs';
import { scheduleRecurringMaintenanceTask } from './schedule-maintenance-task';
import { StaleCodeGenerationRecoveryTask } from './stale-code-generation-recovery';
import { PostgresStaleCodegenRowsRepository } from './stale-codegen-rows.repository';

import type {
  CodegenMaintenanceDependencies,
  RunningMaintenance,
} from '@repo/shared-types/code-generation-events-gateway/maintenance/start-gateway-maintenance';

const SERVICE_NAME = 'codegen.orchestrator';

function createProductionDependencies(): CodegenMaintenanceDependencies {
  return {
    repository: new PostgresStaleCodegenRowsRepository(),
    eventWriter: createJobEventStreamWriter(redisUrl),
    commandClient: createRedisCommandClient(redisUrl),
    listReader: createRedisJsonClient(redisUrl),
    clock: systemClock,
    log: logGenerationPipelineEvent,
  };
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function startCodeGenerationGatewayMaintenance(
  dependencies: CodegenMaintenanceDependencies = createProductionDependencies()
): Promise<RunningMaintenance> {
  const { log } = dependencies;

  // Step 1: drain the legacy lists once. Boot continues even if the drain throws.
  try {
    await drainLegacyCodegenLists(dependencies);
  } catch (error) {
    log('error', `${SERVICE_NAME}.legacy_drain.failed`, { error: describeError(error) });
  }

  // Step 2: the reaper fails stuck rows every minute.
  const reaper = new StaleCodeGenerationRecoveryTask(dependencies);
  const reaperLoop = scheduleRecurringMaintenanceTask({
    intervalMs: CODEGEN_REAPER_INTERVAL_MS,
    runOnce: async () => {
      await reaper.runOneReaperPass();
    },
    onError: (error) => {
      log('error', `${SERVICE_NAME}.reaper.pass_failed`, { error: describeError(error) });
    },
    scheduler: dependencies.scheduler,
  });

  // Step 3: the dead-letter monitor counts dead jobs; the first check runs right away.
  const monitor = new DeadLetterQueueMonitor({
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
  const monitorLoop = scheduleRecurringMaintenanceTask({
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
