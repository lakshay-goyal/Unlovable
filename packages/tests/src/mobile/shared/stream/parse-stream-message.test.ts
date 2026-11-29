import { describe, expect, test } from 'bun:test';
import {
  parseCodeGenerationStreamMessage,
  parsePlanStreamMessage,
  parseStoredStreamMetadata,
} from 'mobile/src/shared/stream/parse-stream-message.ts';

import type { CodeGenerationStreamEvent, PlanStreamEvent } from '@repo/shared-types';

const CREATED_AT = '2026-11-29T10:00:00.000Z';

const planChunk: PlanStreamEvent = {
  type: 'chunk',
  jobId: 'job-1',
  planId: 'plan-1',
  createdAt: CREATED_AT,
  workerId: 'worker-1',
  chunkIndex: 0,
  content: { title: 'Pages', items: ['Home'] },
};

const codegenCompleted: CodeGenerationStreamEvent = {
  type: 'completed',
  jobId: 'job-1',
  codeGenerationId: 'codegen-1',
  planId: 'plan-1',
  createdAt: CREATED_AT,
  workerId: 'worker-1',
  filesCount: 3,
  actionsCount: 4,
};

describe('parsePlanStreamMessage', () => {
  test('returns a plan event that matches the contract', () => {
    expect(parsePlanStreamMessage(JSON.stringify(planChunk))).toEqual(planChunk);
  });

  test('ignores a chunk whose content has no items', () => {
    expect(
      parsePlanStreamMessage(JSON.stringify({ ...planChunk, content: { title: 'Pages' } }))
    ).toBeNull();
  });

  test.each(['not json', 'null', '[]', '{"type":123}'])('ignores message body %p', (data) => {
    expect(parsePlanStreamMessage(data)).toBeNull();
  });

  test('ignores a non-string message body', () => {
    expect(parsePlanStreamMessage(undefined)).toBeNull();
  });
});

describe('parseCodeGenerationStreamMessage', () => {
  test('returns a codegen event that matches the contract', () => {
    expect(parseCodeGenerationStreamMessage(JSON.stringify(codegenCompleted))).toEqual(
      codegenCompleted
    );
  });

  test('ignores a completed event without filesCount', () => {
    const { filesCount: _filesCount, ...missingCount } = codegenCompleted;

    expect(parseCodeGenerationStreamMessage(JSON.stringify(missingCount))).toBeNull();
  });

  test('ignores a body that is not JSON', () => {
    expect(parseCodeGenerationStreamMessage('<xml/>')).toBeNull();
  });
});

describe('parseStoredStreamMetadata', () => {
  const stream = {
    url: 'ws://192.168.1.2:3004/ws/codegen?token=t',
    token: 't',
    expiresAt: '2026-11-29T11:00:00.000Z',
  };

  test('returns the saved stream metadata', () => {
    expect(parseStoredStreamMetadata(JSON.stringify(stream))).toEqual(stream);
  });

  test('returns null when the saved value is not JSON', () => {
    expect(parseStoredStreamMetadata('{')).toBeNull();
  });

  test.each([
    ['no url', { token: 't', expiresAt: stream.expiresAt }],
    ['an empty url', { ...stream, url: '' }],
    ['a numeric token', { ...stream, token: 1 }],
    ['an array', [stream]],
  ])('returns null when the saved value has %s', (_label, value) => {
    expect(parseStoredStreamMetadata(JSON.stringify(value))).toBeNull();
  });
});
