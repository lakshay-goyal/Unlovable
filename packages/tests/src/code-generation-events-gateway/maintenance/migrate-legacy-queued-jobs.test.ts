import { describe, expect, test } from 'bun:test';
import { LEGACY_QUEUED_REQUEST_MESSAGE } from 'code-generation-events-gateway/src/generation-events-gateway-config.ts';
import { drainLegacyCodegenLists } from 'code-generation-events-gateway/src/maintenance/migrate-legacy-queued-jobs.ts';

import {
  CODEGEN_REQUEST_QUEUE,
  CODEGEN_RESTORE_QUEUE,
  CODEGEN_WORKER_QUEUE,
  buildCodegenEventStreamKey,
} from '@repo/service-integrations/constants';

import { InMemoryJobEventStream } from '../../durable-job-runtime/testing';

import { FakeLegacyListReader } from './__test-helpers__/fake-legacy-list-reader';
import { InMemoryStaleCodegenRowsRepository } from './__test-helpers__/in-memory-stale-codegen-rows.repository';

import type { PipelineLogger } from '@repo/shared-types/durable-job-runtime/index';

type LogLine = { level: string; stage: string; fields: Record<string, unknown> };

function createLogCollector() {
  const lines: LogLine[] = [];
  const log: PipelineLogger = (level, stage, fields = {}) => {
    lines.push({ level, stage, fields });
  };
  return { lines, log };
}

function legacyCodegenRequest(codeGenerationId: string) {
  return {
    jobId: `job-${codeGenerationId}`,
    codeGenerationId,
    planId: `plan-${codeGenerationId}`,
    userId: 'user-1',
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('drainLegacyCodegenLists', () => {
  // TP06 (R3, R4, R5, E6, E7)
  test('TP06 fails active rows from legacy requests, drops restores and skips unreadable items', async () => {
    const listReader = new FakeLegacyListReader();
    const repository = new InMemoryStaleCodegenRowsRepository();
    const eventStream = new InMemoryJobEventStream();
    const { lines, log } = createLogCollector();
    repository.addCodeGeneration({
      id: 'codegen-active',
      jobId: 'job-codegen-active',
      planId: 'plan-codegen-active',
      status: 'queued',
    });
    repository.addCodeGeneration({ id: 'codegen-done', status: 'completed' });
    listReader.pushItem(CODEGEN_REQUEST_QUEUE, legacyCodegenRequest('codegen-active'));
    listReader.pushUnparseableItem(CODEGEN_REQUEST_QUEUE);
    listReader.pushItem(CODEGEN_WORKER_QUEUE, {
      ...legacyCodegenRequest('codegen-done'),
      workerId: 'worker-1',
    });
    listReader.pushItem(CODEGEN_RESTORE_QUEUE, { codeGenerationId: 'codegen-restore' });

    const result = await drainLegacyCodegenLists({
      listReader,
      repository,
      eventWriter: eventStream,
      log,
    });

    expect(result).toEqual({ failedRows: 1, droppedRestores: 1, unreadable: 1 });
    expect(repository.codeGenerations.get('codegen-active')).toMatchObject({
      status: 'failed',
      errorMessage: LEGACY_QUEUED_REQUEST_MESSAGE,
    });
    expect(repository.codeGenerations.get('codegen-done')?.status).toBe('completed');
    const activeEvents = eventStream.eventsForStream<Record<string, unknown>>(
      buildCodegenEventStreamKey('codegen-active')
    );
    expect(activeEvents.map((entry) => entry.event)).toMatchObject([
      {
        type: 'error',
        jobId: 'job-codegen-active',
        codeGenerationId: 'codegen-active',
        planId: 'plan-codegen-active',
        message: LEGACY_QUEUED_REQUEST_MESSAGE,
      },
    ]);
    expect(eventStream.eventsForStream(buildCodegenEventStreamKey('codegen-done'))).toHaveLength(0);
    expect(eventStream.publishedMessages).toHaveLength(1);
    expect(listReader.remainingItems(CODEGEN_REQUEST_QUEUE)).toBe(0);
    expect(listReader.remainingItems(CODEGEN_WORKER_QUEUE)).toBe(0);
    expect(listReader.remainingItems(CODEGEN_RESTORE_QUEUE)).toBe(0);
    expect(lines).toContainEqual(
      expect.objectContaining({
        stage: 'codegen.orchestrator.legacy_drain.restore_dropped',
        fields: expect.objectContaining({ codeGenerationId: 'codegen-restore' }),
      })
    );
    expect(lines.map((line) => line.stage)).toContain(
      'codegen.orchestrator.legacy_drain.item_failed'
    );
  });

  test('TP06 an item without a string codeGenerationId is unreadable and the drain continues', async () => {
    const listReader = new FakeLegacyListReader();
    const repository = new InMemoryStaleCodegenRowsRepository();
    const eventStream = new InMemoryJobEventStream();
    repository.addCodeGeneration({ id: 'codegen-active', status: 'running' });
    listReader.pushItem(CODEGEN_REQUEST_QUEUE, { jobId: 'job-x', codeGenerationId: 42 });
    listReader.pushItem(CODEGEN_REQUEST_QUEUE, 'not an object');
    listReader.pushItem(CODEGEN_REQUEST_QUEUE, legacyCodegenRequest('codegen-active'));

    const result = await drainLegacyCodegenLists({
      listReader,
      repository,
      eventWriter: eventStream,
      log: createLogCollector().log,
    });

    expect(result).toEqual({ failedRows: 1, droppedRestores: 0, unreadable: 2 });
    expect(repository.codeGenerations.get('codegen-active')?.status).toBe('failed');
  });

  test('TP06 empty legacy lists drain to zeros', async () => {
    const result = await drainLegacyCodegenLists({
      listReader: new FakeLegacyListReader(),
      repository: new InMemoryStaleCodegenRowsRepository(),
      eventWriter: new InMemoryJobEventStream(),
      log: createLogCollector().log,
    });

    expect(result).toEqual({ failedRows: 0, droppedRestores: 0, unreadable: 0 });
  });

  test('TP06 a failing event publish is logged and the drain still fails the next row', async () => {
    const listReader = new FakeLegacyListReader();
    const repository = new InMemoryStaleCodegenRowsRepository();
    const eventStream = new InMemoryJobEventStream();
    repository.addCodeGeneration({ id: 'codegen-a', status: 'queued' });
    repository.addCodeGeneration({ id: 'codegen-b', status: 'queued' });
    listReader.pushItem(CODEGEN_REQUEST_QUEUE, legacyCodegenRequest('codegen-a'));
    listReader.pushItem(CODEGEN_REQUEST_QUEUE, legacyCodegenRequest('codegen-b'));
    eventStream.failNextAppendWith(new Error('redis down'));

    const result = await drainLegacyCodegenLists({
      listReader,
      repository,
      eventWriter: eventStream,
      log: createLogCollector().log,
    });

    expect(result.failedRows).toBe(2);
    expect(repository.codeGenerations.get('codegen-b')?.status).toBe('failed');
    expect(eventStream.eventsForStream(buildCodegenEventStreamKey('codegen-b'))).toHaveLength(1);
  });

  // TP14 (R5, E13)
  test('TP14 a corrupt JSON item between valid ones is counted unreadable and the valid ones are handled', async () => {
    const listReader = new FakeLegacyListReader();
    const repository = new InMemoryStaleCodegenRowsRepository();
    const eventStream = new InMemoryJobEventStream();
    const { lines, log } = createLogCollector();
    repository.addCodeGeneration({ id: 'codegen-a', status: 'queued' });
    repository.addCodeGeneration({ id: 'codegen-b', status: 'assigned' });
    listReader.pushItem(CODEGEN_WORKER_QUEUE, legacyCodegenRequest('codegen-a'));
    listReader.pushUnparseableItem(CODEGEN_WORKER_QUEUE);
    listReader.pushItem(CODEGEN_WORKER_QUEUE, legacyCodegenRequest('codegen-b'));
    listReader.pushItem(CODEGEN_RESTORE_QUEUE, { codeGenerationId: 'codegen-restore' });

    const result = await drainLegacyCodegenLists({
      listReader,
      repository,
      eventWriter: eventStream,
      log,
    });

    expect(result).toEqual({ failedRows: 2, droppedRestores: 1, unreadable: 1 });
    expect(repository.codeGenerations.get('codegen-b')?.status).toBe('failed');
    expect(
      lines.filter((line) => line.stage === 'codegen.orchestrator.legacy_drain.item_failed')
    ).toHaveLength(1);
  });

  // TP15 (R5, R12, E15)
  test('TP15 a reader that always rejects stops each list after one failure and the drain resolves', async () => {
    const { lines, log } = createLogCollector();
    const brokenReader = {
      async blockingPopJson<TValue>(): Promise<TValue | null> {
        throw new Error('connection closed');
      },
    };

    await drainLegacyCodegenLists({
      listReader: brokenReader,
      repository: new InMemoryStaleCodegenRowsRepository(),
      eventWriter: new InMemoryJobEventStream(),
      log,
    });

    expect(
      lines.filter((line) => line.stage === 'codegen.orchestrator.legacy_drain.item_failed')
    ).toHaveLength(3);
  });
});
