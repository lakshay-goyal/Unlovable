import { describe, expect, test } from 'bun:test';

import {
  InvalidStreamEventError,
  parsePublishedStreamEventMeta,
  parseStreamEventBase,
} from '@repo/validation-schemas/src/events/stream-event-parsing.ts';

describe('stream event base parsing', () => {
  test('any object with a non-empty type is accepted and returned with all its keys', () => {
    const event = { type: 'future_event', extra: 1 };

    expect(parseStreamEventBase(event)).toBe(event);
  });

  test.each(
    [null, 'queued', 7, [], {}, { type: '' }, { type: 3 }].map((value) => [value] as const)
  )('a value without a string type (%p) is rejected', (raw) => {
    expect(() => parseStreamEventBase(raw)).toThrow(InvalidStreamEventError);
  });

  test('a live message must carry its stream id and key', () => {
    expect(parsePublishedStreamEventMeta({ type: 'x', streamId: '1-0', streamKey: 's' })).toEqual({
      type: 'x',
      streamId: '1-0',
      streamKey: 's',
    } as never);
    expect(() => parsePublishedStreamEventMeta({ type: 'x', streamKey: 's' })).toThrow(
      'Stream event is invalid at "streamId"'
    );
    expect(() => parsePublishedStreamEventMeta({ type: 'x', streamId: '1-0' })).toThrow(
      'Stream event is invalid at "streamKey"'
    );
  });
});
