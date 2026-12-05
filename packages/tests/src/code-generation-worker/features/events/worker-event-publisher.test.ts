import { describe, expect, test } from 'bun:test';
import { createWorkerEventPublisher } from 'code-generation-worker/src/features/events/worker-event-publisher.ts';

import { InMemoryJobEventStream } from '../../../durable-job-runtime/testing';

import type { CodeGenerationStreamEvent, ProjectStreamEvent } from '@repo/shared-types';

const projectEvent: ProjectStreamEvent = {
  type: 'turn_started',
  projectId: 'project-1',
  turnId: 'turn-1',
  kind: 'edit',
  createdAt: '2026-11-28T00:00:00.000Z',
};

const legacyEvent: CodeGenerationStreamEvent = {
  type: 'queued',
  jobId: 'job-1',
  codeGenerationId: 'cg-1',
  planId: 'plan-1',
  message: 'Queued',
  createdAt: '2026-11-28T00:00:00.000Z',
};

async function messagesOn(stream: InMemoryJobEventStream, channel: string) {
  const received: unknown[] = [];
  await stream.subscribeToChannel({ channel, onMessage: (message) => received.push(message) });
  return received;
}

describe('worker event publisher', () => {
  // TP24 (R9)
  test('TP24 project events go to the project stream and project:events channel', async () => {
    const stream = new InMemoryJobEventStream();
    const publisher = createWorkerEventPublisher(stream);
    const live = await messagesOn(stream, 'project:events');

    await publisher.publishProjectEventSafely(projectEvent);

    expect(stream.eventsForStream('stream:events:project:project-1')).toEqual([
      { streamId: '1-0', event: projectEvent },
    ]);
    expect(live).toEqual([
      { ...projectEvent, streamId: '1-0', streamKey: 'stream:events:project:project-1' },
    ]);
  });

  test('TP24 legacy codegen events go to the codegen stream and codegen:events channel', async () => {
    const stream = new InMemoryJobEventStream();
    const publisher = createWorkerEventPublisher(stream);
    const live = await messagesOn(stream, 'codegen:events');

    await publisher.publishLegacyCodegenEventSafely(legacyEvent);

    expect(stream.eventsForStream('stream:events:codegen:cg-1')).toEqual([
      { streamId: '1-0', event: legacyEvent },
    ]);
    expect(live).toEqual([
      { ...legacyEvent, streamId: '1-0', streamKey: 'stream:events:codegen:cg-1' },
    ]);
  });

  // TP24 (R9, E6)
  test('TP24 a failing append is swallowed and the next event still publishes', async () => {
    const stream = new InMemoryJobEventStream();
    const publisher = createWorkerEventPublisher(stream);
    stream.failNextAppendWith(new Error('redis down'));

    await expect(publisher.publishProjectEventSafely(projectEvent)).resolves.toBeUndefined();
    await publisher.publishProjectEventSafely(projectEvent);

    expect(stream.eventsForStream('stream:events:project:project-1')).toHaveLength(1);
  });

  test('a finished generation stream is set to expire a day later, a running one is not', async () => {
    const stream = new InMemoryJobEventStream();
    const publisher = createWorkerEventPublisher(stream);

    await publisher.publishLegacyCodegenEventSafely(legacyEvent);
    expect(stream.expiredStreams.size).toBe(0);

    await publisher.publishLegacyCodegenEventSafely({
      type: 'completed',
      jobId: 'job-1',
      codeGenerationId: 'cg-1',
      planId: 'plan-1',
      workerId: 'worker-1',
      filesCount: 1,
      actionsCount: 1,
      createdAt: '2026-11-28T00:01:00.000Z',
    });
    await publisher.publishLegacyCodegenEventSafely({
      type: 'error',
      jobId: 'job-2',
      codeGenerationId: 'cg-2',
      planId: 'plan-2',
      workerId: 'worker-1',
      message: 'boom',
      createdAt: '2026-11-28T00:01:00.000Z',
    });

    expect([...stream.expiredStreams.entries()]).toEqual([
      ['stream:events:codegen:cg-1', 86_400],
      ['stream:events:codegen:cg-2', 86_400],
    ]);
  });

  test('project streams are never set to expire', async () => {
    const stream = new InMemoryJobEventStream();
    const publisher = createWorkerEventPublisher(stream);

    await publisher.publishProjectEventSafely(projectEvent);

    expect(stream.expiredStreams.size).toBe(0);
  });
});
