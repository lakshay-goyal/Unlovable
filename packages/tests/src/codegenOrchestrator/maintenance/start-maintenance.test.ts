import { describe, expect, test } from 'bun:test';

import { FakeClock, InMemoryJobEventStream } from '../../pipeline-runtime/testing';

import {
  CODEGEN_REAPER_INTERVAL_MS,
  WATCHED_DEAD_LETTER_STREAMS,
} from 'codegen-orchestrator/src/config.ts';
import { FakeLegacyListReader } from './__test-helpers__/fake-legacy-list-reader';
import { InMemoryStaleCodegenRowsRepository } from './__test-helpers__/in-memory-stale-codegen-rows.repository';

import { startCodegenMaintenance } from 'codegen-orchestrator/src/maintenance/start-maintenance.ts';
import type { PipelineLogger } from '@repo/types/pipeline-runtime/index';
import type { RedisCommandClient } from '@repo/types/pipeline-runtime/job-queue-types';
import type { LegacyListReader } from '@repo/types/codegenOrchestrator/maintenance/legacy-list-drain';
import type { IntervalScheduler } from '@repo/types/codegenOrchestrator/maintenance/run-every';
import type { CodegenMaintenanceDependencies } from '@repo/types/codegenOrchestrator/maintenance/start-maintenance';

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

function createDependencies(overrides: Partial<CodegenMaintenanceDependencies> = {}) {
  const lines: LogLine[] = [];
  const log: PipelineLogger = (level, stage, fields = {}) => {
    lines.push({ level, stage, fields });
  };
  const manualScheduler = createManualScheduler();
  const repository = new InMemoryStaleCodegenRowsRepository();
  const dependencies: CodegenMaintenanceDependencies = {
    repository,
    eventWriter: new InMemoryJobEventStream(),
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

describe('startCodegenMaintenance', () => {
  test('boot still finishes when the legacy drain throws, and the failure is logged', async () => {
    const brokenListReader: LegacyListReader = {
      blockingPopJson: async () => {
        throw new Error('Redis connection refused');
      },
    };
    const lines: LogLine[] = [];
    // The drain's final log line throws, so the error escapes drainLegacyCodegenLists itself.
    const log: PipelineLogger = (level, stage, fields = {}) => {
      if (stage === 'codegen.orchestrator.legacy_drain.completed') {
        throw new Error('log transport closed');
      }
      lines.push({ level, stage, fields });
    };
    const { dependencies } = createDependencies({ listReader: brokenListReader, log });

    const running = await startCodegenMaintenance(dependencies);

    expect(lines).toContainEqual({
      level: 'error',
      stage: 'codegen.orchestrator.legacy_drain.failed',
      fields: { error: 'log transport closed' },
    });
    await running.stop();
  });

  test('the first dead-letter check runs right at start, before any interval tick', async () => {
    const { dependencies } = createDependencies({
      commandClient: createCommandClient(async () => 2),
    });

    const running = await startCodegenMaintenance(dependencies);

    expect(running.getDeadLetterCounts()).toEqual(
      Object.fromEntries(WATCHED_DEAD_LETTER_STREAMS.map((streamKey) => [streamKey, 2]))
    );
    await running.stop();
  });

  test('a failing dead-letter check logs codegen.orchestrator.dead_letters.pass_failed', async () => {
    const { dependencies, lines } = createDependencies({
      commandClient: createCommandClient(async () => {
        throw new Error('XLEN timed out');
      }),
    });

    const running = await startCodegenMaintenance(dependencies);

    expect(lines).toContainEqual({
      level: 'error',
      stage: 'codegen.orchestrator.dead_letters.pass_failed',
      fields: { error: 'XLEN timed out' },
    });
    expect(running.getDeadLetterCounts()).toEqual({});
    await running.stop();
  });

  test('a reaper pass that hits a database error logs codegen.orchestrator.reaper.pass_failed', async () => {
    const { dependencies, lines, repository, manualScheduler } = createDependencies();
    const running = await startCodegenMaintenance(dependencies);
    expect(stagesOf(lines)).not.toContain('codegen.orchestrator.reaper.pass_failed');
    repository.failNextCallWith('failStaleTurns', new Error('DATABASE_URL is required'));

    manualScheduler.tick(CODEGEN_REAPER_INTERVAL_MS);
    await running.stop();

    expect(lines).toContainEqual({
      level: 'error',
      stage: 'codegen.orchestrator.reaper.pass_failed',
      fields: { error: 'DATABASE_URL is required' },
    });
  });
});
