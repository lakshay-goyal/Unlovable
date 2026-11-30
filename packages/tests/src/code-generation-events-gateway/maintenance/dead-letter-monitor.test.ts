import { describe, expect, test } from 'bun:test';
import { WATCHED_DEAD_LETTER_STREAMS } from 'code-generation-events-gateway/src/generation-events-gateway-config.ts';
import { DeadLetterQueueMonitor } from 'code-generation-events-gateway/src/maintenance/dead-letter-monitor.ts';

import type { PipelineLogger } from '@repo/shared-types/durable-job-runtime/index';
import type { RedisCommandClient } from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

const CODEGEN_DEAD = 'stream:jobs:codegen:dead';
const PREVIEW_DEAD = 'stream:jobs:preview:dead';

type LogLine = { level: string; stage: string; fields: Record<string, unknown> };

/** Answers XLEN from a map like Redis does: a key that does not exist has length 0. */
function createXlenClient(lengths: Record<string, number>) {
  const state = { lengths: { ...lengths }, failing: false };
  const client: RedisCommandClient = {
    async send(command, args) {
      if (state.failing) throw new Error('ECONNREFUSED');
      if (command !== 'XLEN') throw new Error(`unexpected command ${command}`);
      return state.lengths[args[0] ?? ''] ?? 0;
    },
    close() {},
  };
  return { client, state };
}

function createMonitor(lengths: Record<string, number>) {
  const lines: LogLine[] = [];
  const log: PipelineLogger = (level, stage, fields = {}) => lines.push({ level, stage, fields });
  const { client, state } = createXlenClient(lengths);
  const monitor = new DeadLetterQueueMonitor({
    commandClient: client,
    streamKeys: [CODEGEN_DEAD, PREVIEW_DEAD],
    log,
    serviceName: 'codegen.orchestrator',
  });
  return { monitor, lines, state };
}

describe('DeadLetterQueueMonitor', () => {
  test('TP10 the codegen orchestrator watches the codegen and preview dead-letter streams', () => {
    expect([...WATCHED_DEAD_LETTER_STREAMS]).toEqual([CODEGEN_DEAD, PREVIEW_DEAD]);
  });

  // TP10 (R11, E9)
  test('TP10 reports each dead-letter count and warns once when any is above zero', async () => {
    const { monitor, lines } = createMonitor({ [CODEGEN_DEAD]: 3 });

    const counts = await monitor.checkDeadLetterCounts();

    expect(counts).toEqual({ [CODEGEN_DEAD]: 3, [PREVIEW_DEAD]: 0 });
    expect(monitor.getLatestCounts()).toEqual({ [CODEGEN_DEAD]: 3, [PREVIEW_DEAD]: 0 });
    const warnings = lines.filter(
      (line) => line.level === 'warn' && line.stage === 'codegen.orchestrator.dead_letters.present'
    );
    expect(warnings).toHaveLength(1);
  });

  test('TP10 missing dead-letter streams count as zero and log no warning', async () => {
    const { monitor, lines } = createMonitor({});

    expect(await monitor.checkDeadLetterCounts()).toEqual({ [CODEGEN_DEAD]: 0, [PREVIEW_DEAD]: 0 });
    expect(lines.filter((line) => line.level === 'warn')).toHaveLength(0);
  });

  test('TP10 before the first check the latest counts are empty', () => {
    const { monitor } = createMonitor({ [CODEGEN_DEAD]: 3 });

    expect(monitor.getLatestCounts()).toEqual({});
  });

  // E10 (R12): Redis down during a check keeps the last good counts for /health.
  test('TP10 a failed check keeps the latest counts at the last successful values', async () => {
    const { monitor, state } = createMonitor({ [CODEGEN_DEAD]: 2 });
    await monitor.checkDeadLetterCounts();
    state.failing = true;

    // The scheduleRecurringMaintenanceTask onError path logs `.dead_letters.pass_failed`; whether the check rejects is not part of the contract.
    await monitor.checkDeadLetterCounts().catch(() => undefined);
    expect(monitor.getLatestCounts()).toEqual({ [CODEGEN_DEAD]: 2, [PREVIEW_DEAD]: 0 });
  });

  test('TP10 a string XLEN reply is converted to a number', async () => {
    const lines: LogLine[] = [];
    const monitor = new DeadLetterQueueMonitor({
      commandClient: { send: async () => '7', close() {} },
      streamKeys: [CODEGEN_DEAD],
      log: (level, stage, fields = {}) => lines.push({ level, stage, fields }),
      serviceName: 'codegen.orchestrator',
    });

    expect(await monitor.checkDeadLetterCounts()).toEqual({ [CODEGEN_DEAD]: 7 });
  });
});
