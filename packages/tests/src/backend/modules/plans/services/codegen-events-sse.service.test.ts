import { describe, expect, test } from 'bun:test';
import type { CodeGenerationStreamEvent } from '@repo/types';
import type { Request, Response } from 'express';

import { NotFoundError } from 'backend/src/errors/api-error.ts';

import { createInMemoryPlansModuleRepositories } from '../repositories/__tests__/in-memory-plans-module-repositories';
import { CodegenEventsSseService } from 'backend/src/modules/plans/services/codegen-events-sse.service.ts';
import type { ResumableSseStreamOptions } from '@repo/types/backend/shared/sse/resumable-sse-stream';

const ownerId = 'user-owner';
const strangerId = 'user-stranger';

/** An Express-like request carrying only the headers and query the SSE service reads. */
function fakeRequest(
  setup: { headers?: Record<string, string>; query?: Record<string, string> } = {}
): Request {
  const headers = Object.fromEntries(
    Object.entries(setup.headers ?? {}).map(([name, value]) => [name.toLowerCase(), value])
  );
  const readHeader = (name: string) => headers[name.toLowerCase()];
  return {
    headers,
    query: setup.query ?? {},
    get: readHeader,
    header: readHeader,
    on: () => undefined,
  } as unknown as Request;
}

const response = {} as Response;

function createService() {
  const repositories = createInMemoryPlansModuleRepositories();
  const streamedWith: ResumableSseStreamOptions<CodeGenerationStreamEvent>[] = [];
  const service = new CodegenEventsSseService({
    codeGenerationsRepository: repositories.codeGenerationsRepository,
    streamResumableEventsToResponse: async (options) => {
      streamedWith.push(options as ResumableSseStreamOptions<CodeGenerationStreamEvent>);
    },
  });
  return { service, store: repositories.store, streamedWith };
}

describe('CodegenEventsSseService', () => {
  // TP14 (R12, E10)
  test('TP14 an old completed generation streams its codegen stream with one terminal completed event to send when the stream is empty', async () => {
    // Arrange
    const { service, store, streamedWith } = createService();
    const record = store.addCodeGeneration({
      planId: 'plan-1',
      status: 'completed',
      jobId: 'job-1',
      workerId: 'worker-1',
      files: [
        { path: 'a.ts', content: 'a' },
        { path: 'b.ts', content: 'b' },
        { path: 'c.ts', content: 'c' },
      ],
      actions: [{ type: 'file' }, { type: 'shell' }],
    });
    const request = fakeRequest();

    // Act
    await service.streamCodeGenerationEvents({
      request,
      response,
      userId: ownerId,
      codeGenerationId: record.id,
    });

    // Assert
    expect(streamedWith).toHaveLength(1);
    const options = streamedWith[0]!;
    expect(options.request).toBe(request);
    expect(options.response).toBe(response);
    expect(options.streamKey).toBe(`stream:events:codegen:${record.id}`);
    expect(options.pubSubChannel).toBe('codegen:events');
    expect(options.lastEventId).toBeNull();
    expect(options.eventsToSendWhenStreamIsEmpty).toEqual([
      {
        type: 'completed',
        jobId: 'job-1',
        codeGenerationId: record.id,
        planId: 'plan-1',
        workerId: 'worker-1',
        filesCount: 3,
        actionsCount: 2,
        createdAt: expect.any(String),
      },
    ]);
  });

  test('TP14 a running generation streams with no terminal events and a failed one with its error event', async () => {
    // Arrange
    const { service, store, streamedWith } = createService();
    const running = store.addCodeGeneration({ planId: 'plan-1', status: 'running' });
    const failed = store.addCodeGeneration({
      planId: 'plan-1',
      status: 'failed',
      jobId: 'job-2',
      workerId: null,
      errorMessage: 'The model stopped early.',
    });

    // Act
    for (const record of [running, failed]) {
      await service.streamCodeGenerationEvents({
        request: fakeRequest(),
        response,
        userId: ownerId,
        codeGenerationId: record.id,
      });
    }

    // Assert
    expect(streamedWith[0]!.eventsToSendWhenStreamIsEmpty).toEqual([]);
    expect(streamedWith[1]!.eventsToSendWhenStreamIsEmpty).toEqual([
      {
        type: 'error',
        jobId: 'job-2',
        codeGenerationId: failed.id,
        planId: 'plan-1',
        workerId: '',
        message: 'The model stopped early.',
        createdAt: expect.any(String),
      },
    ]);
  });

  // TP22 (R18) — the owner check, at service level
  test("TP22 another user's generation is answered not found", async () => {
    // Arrange
    const { service, store } = createService();
    const record = store.addCodeGeneration({ planId: 'plan-1', status: 'running' });

    // Act
    const stream = service.streamCodeGenerationEvents({
      request: fakeRequest(),
      response,
      userId: strangerId,
      codeGenerationId: record.id,
    });

    // Assert
    await expect(stream).rejects.toBeInstanceOf(NotFoundError);
    await expect(stream).rejects.toThrow('Code generation not found.');
  });

  // TP15 (R12, E11)
  test('TP15 a valid Last-Event-ID is forwarded and a malformed one is ignored', async () => {
    // Arrange
    const { service, store, streamedWith } = createService();
    const record = store.addCodeGeneration({ planId: 'plan-1', status: 'running' });
    const requests = [
      fakeRequest({ headers: { 'Last-Event-ID': '1764324000000-3' } }),
      fakeRequest({ headers: { 'Last-Event-ID': 'abc' } }),
      fakeRequest({ query: { lastEventId: '1764324000000-7' } }),
      fakeRequest({ query: { lastEventId: '42' } }),
    ];

    // Act
    for (const request of requests) {
      await service.streamCodeGenerationEvents({
        request,
        response,
        userId: ownerId,
        codeGenerationId: record.id,
      });
    }

    // Assert
    expect(streamedWith.map((options) => options.lastEventId)).toEqual([
      '1764324000000-3',
      null,
      '1764324000000-7',
      null,
    ]);
  });
});
