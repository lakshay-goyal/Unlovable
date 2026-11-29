import { describe, expect, test } from 'bun:test';

import { parseCodeGenerationStreamEvent } from '@repo/validation-schemas/src/events/codegen-stream-events.ts';

import type { CodeGenerationStreamEvent } from '@repo/shared-types';

const ids = {
  jobId: 'job-1',
  codeGenerationId: 'cg-1',
  planId: 'plan-1',
  createdAt: '2026-11-28T10:00:00.000Z',
};

const validEvents: CodeGenerationStreamEvent[] = [
  { type: 'queued', ...ids, message: 'Queued' },
  { type: 'claimed', ...ids, workerId: 'w-1', message: 'Claimed' },
  { type: 'artifact_metadata', ...ids, workerId: 'w-1', artifactId: 'a-1', title: 'Todo' },
  { type: 'xml_chunk', ...ids, workerId: 'w-1', chunkIndex: 3, delta: '<boltAction' },
  {
    type: 'stage_log',
    ...ids,
    stage: 'codegen.llm',
    level: 'info',
    message: 'started',
    metadata: { tokens: 12, cached: false, model: null },
  },
  { type: 'sandbox_status', ...ids, workerId: 'w-1', status: 'installing', message: 'npm i' },
  {
    type: 'sandbox_ready',
    ...ids,
    workerId: 'w-1',
    sandboxId: 'sb-1',
    template: 'vite',
    previewUrl: 'https://preview.example',
    port: 5173,
  },
  { type: 'sandbox_error', ...ids, workerId: 'w-1', message: 'crashed' },
  { type: 'completed', ...ids, workerId: 'w-1', filesCount: 4, actionsCount: 6 },
  { type: 'error', ...ids, message: 'boom' },
  { type: 'heartbeat', ...ids },
];

describe('code generation stream event schema', () => {
  test.each(validEvents.map((event) => [event.type, event] as const))(
    'a valid %s event is accepted unchanged',
    (_type, event) => {
      expect(parseCodeGenerationStreamEvent(event)).toBe(event);
    }
  );

  test('a sandbox status outside the known set is rejected at "status"', () => {
    const event = {
      type: 'sandbox_status',
      ...ids,
      workerId: 'w-1',
      status: 'melting',
      message: 'x',
    };

    expect(() => parseCodeGenerationStreamEvent(event)).toThrow(
      'Stream event is invalid at "status"'
    );
  });

  test('stage_log metadata with a nested object is rejected', () => {
    const event = {
      type: 'stage_log',
      ...ids,
      stage: 's',
      level: 'info',
      message: 'm',
      metadata: { nested: { a: 1 } },
    };

    expect(() => parseCodeGenerationStreamEvent(event)).toThrow(
      'Stream event is invalid at "metadata.nested"'
    );
  });

  test('a plan event (no codeGenerationId) is not a codegen event', () => {
    expect(() =>
      parseCodeGenerationStreamEvent({
        type: 'heartbeat',
        jobId: 'job-1',
        planId: 'plan-1',
        createdAt: 'x',
      })
    ).toThrow('Stream event is invalid at "codeGenerationId"');
  });
});
