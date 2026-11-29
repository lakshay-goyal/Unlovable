import { describe, expect, test } from 'bun:test';

import { parseStoredStream } from 'web/features/plan/utils/stored-stream.ts';

describe('parseStoredStream', () => {
  test('returns the saved stream metadata', () => {
    const stream = {
      url: 'ws://localhost:3003/ws/plans?token=t',
      token: 't',
      expiresAt: '2026-11-29T11:00:00.000Z',
    };

    expect(parseStoredStream(JSON.stringify(stream))).toEqual(stream);
  });

  test('returns null when nothing is saved', () => {
    expect(parseStoredStream(null)).toBeNull();
    expect(parseStoredStream('')).toBeNull();
  });

  test('returns null when the saved value is not JSON', () => {
    expect(parseStoredStream('{"url":')).toBeNull();
  });

  test.each(['null', '42', '"ws://x"', '[]', '{"url":42}'])(
    'returns null when the saved value %p has the wrong shape',
    (value) => {
      expect(parseStoredStream(value)).toBeNull();
    }
  );
});
