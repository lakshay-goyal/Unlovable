import { createBackendEventPublisher } from 'backend/src/shared/events/backend-event-publisher.ts';
import { describe, expect, test } from 'bun:test';

import { InMemoryJobEventStream } from '../../../durable-job-runtime/testing';

import type { CodeGenerationStreamEvent, ProjectStreamEvent } from '@repo/shared-types';

const projectEvent: ProjectStreamEvent = {
  type: 'turn_queued',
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

describe('backend event publisher', () => {
  // TP34 (R13)
  test('TP34 project events go to the project stream and project:events channel', async () => {
    const stream = new InMemoryJobEventStream();
    const publisher = createBackendEventPublisher(stream);
    const live = await messagesOn(stream, 'project:events');

    await publisher.publishProjectEventSafely(projectEvent);

    expect(stream.eventsForStream('stream:events:project:project-1')).toEqual([
      { streamId: '1-0', event: projectEvent },
    ]);
    expect(live).toEqual([
      { ...projectEvent, streamId: '1-0', streamKey: 'stream:events:project:project-1' },
    ]);
  });

  test('TP34 legacy codegen events go to the codegen stream and codegen:events channel', async () => {
    const stream = new InMemoryJobEventStream();
    const publisher = createBackendEventPublisher(stream);
    const live = await messagesOn(stream, 'codegen:events');

    await publisher.publishLegacyCodegenEventSafely(legacyEvent);

    expect(stream.eventsForStream('stream:events:codegen:cg-1')).toEqual([
      { streamId: '1-0', event: legacyEvent },
    ]);
    expect(live).toHaveLength(1);
  });

  // TP34 (R13, E6)
  test('TP34 a failing append never throws to the caller', async () => {
    const stream = new InMemoryJobEventStream();
    const publisher = createBackendEventPublisher(stream);
    stream.failNextAppendWith(new Error('redis down'));

    await expect(publisher.publishLegacyCodegenEventSafely(legacyEvent)).resolves.toBeUndefined();
    await publisher.publishLegacyCodegenEventSafely(legacyEvent);

    expect(stream.eventsForStream('stream:events:codegen:cg-1')).toHaveLength(1);
  });
});
