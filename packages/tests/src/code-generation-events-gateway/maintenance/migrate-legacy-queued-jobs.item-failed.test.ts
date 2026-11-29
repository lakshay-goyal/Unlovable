import { describe, expect, test } from 'bun:test';
import { drainLegacyCodegenLists } from 'code-generation-events-gateway/src/maintenance/migrate-legacy-queued-jobs.ts';

import { CODEGEN_REQUEST_QUEUE, CODEGEN_WORKER_QUEUE } from '@repo/service-integrations/constants';

import { InMemoryJobEventStream } from '../../durable-job-runtime/testing';

import { FakeLegacyListReader } from './__test-helpers__/fake-legacy-list-reader';
import { InMemoryStaleCodegenRowsRepository } from './__test-helpers__/in-memory-stale-codegen-rows.repository';

import type { PipelineLogger } from '@repo/shared-types/durable-job-runtime/index';

// R5, E8: a legacy item the drain could not handle is already off the list, so its
// item_failed log line must say which list it came from and which row it referenced.

type LogLine = { level: string; stage: string; fields: Record<string, unknown> };

const ITEM_FAILED_STAGE = 'codegen.orchestrator.legacy_drain.item_failed';

function createLogCollector() {
  const lines: LogLine[] = [];
  const log: PipelineLogger = (level, stage, fields = {}) => {
    lines.push({ level, stage, fields });
  };
  return { lines, log };
}

describe('drainLegacyCodegenLists item_failed logs', () => {
  test('a database error while failing the row logs the queue and the codeGenerationId of the lost request', async () => {
    const listReader = new FakeLegacyListReader();
    const repository = new InMemoryStaleCodegenRowsRepository();
    const { lines, log } = createLogCollector();
    repository.addCodeGeneration({ id: 'codegen-lost', status: 'queued' });
    repository.failNextCallWith('failCodeGenerationIfActive', new Error('connection refused'));
    listReader.pushItem(CODEGEN_WORKER_QUEUE, { codeGenerationId: 'codegen-lost', jobId: 'job-1' });

    const result = await drainLegacyCodegenLists({
      listReader,
      repository,
      eventWriter: new InMemoryJobEventStream(),
      log,
    });

    expect(result).toEqual({ failedRows: 0, droppedRestores: 0, unreadable: 1 });
    expect(lines.filter((line) => line.stage === ITEM_FAILED_STAGE)).toEqual([
      {
        level: 'warn',
        stage: ITEM_FAILED_STAGE,
        fields: {
          queue: CODEGEN_WORKER_QUEUE,
          codeGenerationId: 'codegen-lost',
          error: 'connection refused',
        },
      },
    ]);
  });

  test('an item without a codeGenerationId logs the queue it was popped from', async () => {
    const listReader = new FakeLegacyListReader();
    const { lines, log } = createLogCollector();
    listReader.pushItem(CODEGEN_REQUEST_QUEUE, { jobId: 'job-without-row', codeGenerationId: '' });

    await drainLegacyCodegenLists({
      listReader,
      repository: new InMemoryStaleCodegenRowsRepository(),
      eventWriter: new InMemoryJobEventStream(),
      log,
    });

    expect(lines.filter((line) => line.stage === ITEM_FAILED_STAGE)).toEqual([
      {
        level: 'warn',
        stage: ITEM_FAILED_STAGE,
        fields: { queue: CODEGEN_REQUEST_QUEUE, reason: 'missing codeGenerationId' },
      },
    ]);
  });
});
