import { describe, expect, test } from 'bun:test';

import {
  STREAM_START_ID,
  isStreamIdGreaterThan,
} from 'backend/src/shared/sse/stream-id-comparison.ts';

describe('stream id comparison', () => {
  // TP01 (R10, E4)
  test('TP01 stream ids compare numerically by milliseconds then sequence', () => {
    expect(isStreamIdGreaterThan('10-0', '9-0')).toBe(true);
    expect(isStreamIdGreaterThan('9-0', '10-0')).toBe(false);
    expect(isStreamIdGreaterThan('5-1', '5-2')).toBe(false);
    expect(isStreamIdGreaterThan('5-2', '5-1')).toBe(true);
    expect(isStreamIdGreaterThan('5-10', '5-9')).toBe(true);
    expect(isStreamIdGreaterThan('5-1', '5-1')).toBe(false);
  });

  test('TP01 malformed ids compare as the stream start', () => {
    expect(STREAM_START_ID).toBe('0-0');
    expect(isStreamIdGreaterThan('abc', '0-0')).toBe(false);
    expect(isStreamIdGreaterThan('1-0', 'abc')).toBe(true);
  });
});
