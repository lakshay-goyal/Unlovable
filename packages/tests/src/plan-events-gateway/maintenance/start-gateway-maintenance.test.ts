import { describe, expect, test } from 'bun:test';
import {
  PLAN_REAPER_INTERVAL_MS,
  WATCHED_DEAD_LETTER_STREAMS,
} from 'plan-events-gateway/src/generation-events-gateway-config.ts';
import { startPlanGatewayMaintenance } from 'plan-events-gateway/src/maintenance/start-gateway-maintenance.ts';

import { FakeClock, InMemoryJobQueueProducer } from '../../durable-job-runtime/testing';

import { FakeLegacyListReader } from './__test-helpers__/fake-legacy-list-reader';
import { InMemoryStalePlanRowsRepository } from './__test-helpers__/in-memory-stale-plan-rows.repository';

import type { PlanStreamEvent } from '@repo/service-integrations/plans';
import type { PipelineLogger } from '@repo/shared-types/durable-job-runtime/index';
import type { RedisCommandClient } from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';
import type { LegacyListReader } from '@repo/shared-types/plan-events-gateway/maintenance/migrate-legacy-queued-jobs';
import type { IntervalScheduler } from '@repo/shared-types/plan-events-gateway/maintenance/schedule-maintenance-task';
import type { PlanMaintenanceDependencies } from '@repo/shared-types/plan-events-gateway/maintenance/start-gateway-maintenance';

// R5, R11, R12: the wiring in start-maintenance.ts (boot survives a failing drain, the first
// dead-letter check runs at once, pass failures are logged under their stage names).

type LogLine = { level: string; stage: string; fields: Record<string, unknown> };

/** Interval timers fired by hand: `tick(intervalMs)` runs every callback registered with that interval. */
function createManualScheduler() {
  const timers = new Map<number, { callback: () => void; milliseconds: number }>();
  let nextHandle = 1;
  const scheduler: IntervalScheduler = {
    setInterval(callback, milliseconds) {
      const handle = nextHandle++;
      timers.set(handle, { callback, milliseconds });
      return handle as unknown as ReturnType<typeof setInterval>;
    },
    clearInterval(handle) {
      timers.delete(handle as unknown as number);
    },
  };
  return {
    scheduler,
    tick(milliseconds: number) {
      for (const timer of [...timers.values()]) {
        if (timer.milliseconds === milliseconds) timer.callback();
      }
    },
  };
}

function createCommandClient(send: RedisCommandClient['send']): RedisCommandClient {
  return { send, close: () => {} };
}

function createDependencies(overrides: Partial<PlanMaintenanceDependencies> = {}) {
  const lines: LogLine[] = [];
  const log: PipelineLogger = (level, stage, fields = {}) => {
    lines.push({ level, stage, fields });
  };
  const publishedEvents: PlanStreamEvent[] = [];
  const manualScheduler = createManualScheduler();
  const repository = new InMemoryStalePlanRowsRepository();
  const dependencies: PlanMaintenanceDependencies = {
    repository,
    planJobQueue: new InMemoryJobQueueProducer(),
    publishPlanEvent: async (event) => {
      publishedEvents.push(event);
    },
    commandClient: createCommandClient(async () => 0),
    listReader: new FakeLegacyListReader(),
    clock: new FakeClock(),
    log,
    scheduler: manualScheduler.scheduler,
    ...overrides,
  };
  return { dependencies, lines, repository, manualScheduler };
}

const stagesOf = (lines: LogLine[]) => lines.map((line) => line.stage);

describe('startPlanGatewayMaintenance', () => {
  test('boot still finishes when the legacy drain throws, and the failure is logged', async () => {
    const brokenListReader: LegacyListReader = {
      blockingPopJson: async () => {
        throw new Error('Redis connection refused');
      },
    };
    const lines: LogLine[] = [];
    // The drain's final log line throws, so the error escapes drainLegacyPlanLists itself.
    const log: PipelineLogger = (level, stage, fields = {}) => {
      if (stage === 'orchestrator.legacy_drain.completed') {
        throw new Error('log transport closed');
      }
      lines.push({ level, stage, fields });
    };
    const { dependencies } = createDependencies({ listReader: brokenListReader, log });

    const running = await startPlanGatewayMaintenance(dependencies);

    expect(lines).toContainEqual({
      level: 'error',
      stage: 'orchestrator.legacy_drain.failed',
      fields: { error: 'log transport closed' },
    });
    await running.stop();
  });

  test('the first dead-letter check runs right at start, before any interval tick', async () => {
    const { dependencies } = createDependencies({
      commandClient: createCommandClient(async () => 2),
    });

    const running = await startPlanGatewayMaintenance(dependencies);

    expect(running.getDeadLetterCounts()).toEqual(
      Object.fromEntries(WATCHED_DEAD_LETTER_STREAMS.map((streamKey) => [streamKey, 2]))
    );
    await running.stop();
  });

  test('a failing dead-letter check logs orchestrator.dead_letters.pass_failed', async () => {
    const { dependencies, lines } = createDependencies({
      commandClient: createCommandClient(async () => {
        throw new Error('XLEN timed out');
      }),
    });

    const running = await startPlanGatewayMaintenance(dependencies);

    expect(lines).toContainEqual({
      level: 'error',
      stage: 'orchestrator.dead_letters.pass_failed',
      fields: { error: 'XLEN timed out' },
    });
    expect(running.getDeadLetterCounts()).toEqual({});
    await running.stop();
  });

  test('a reaper pass that hits a database error logs orchestrator.reaper.pass_failed', async () => {
    const { dependencies, lines, repository, manualScheduler } = createDependencies();
    const running = await startPlanGatewayMaintenance(dependencies);
    expect(stagesOf(lines)).not.toContain('orchestrator.reaper.pass_failed');
    repository.failNextCallWith(new Error('DATABASE_URL is required'));

    manualScheduler.tick(PLAN_REAPER_INTERVAL_MS);
    await running.stop();

    expect(lines).toContainEqual({
      level: 'error',
      stage: 'orchestrator.reaper.pass_failed',
      fields: { error: 'DATABASE_URL is required' },
    });
  });
});
