/** The id before the first entry of every Redis stream. */
export const STREAM_START_ID = '0-0';

const STREAM_ID_PATTERN = /^(\d+)-(\d+)$/;

/** Splits "milliseconds-sequence" into two numbers; a malformed id counts as the stream start. */
function parseStreamId(streamId: string): { milliseconds: number; sequence: number } {
  const match = STREAM_ID_PATTERN.exec(streamId);
  if (!match) {
    return { milliseconds: 0, sequence: 0 };
  }

  return { milliseconds: Number(match[1]), sequence: Number(match[2]) };
}

/** True when `left` comes after `right` in a Redis stream (numbers, never string order). */
export function isStreamIdGreaterThan(left: string, right: string): boolean {
  const leftId = parseStreamId(left);
  const rightId = parseStreamId(right);

  if (leftId.milliseconds !== rightId.milliseconds) {
    return leftId.milliseconds > rightId.milliseconds;
  }

  return leftId.sequence > rightId.sequence;
}

/** True when the id has the "milliseconds-sequence" shape a Redis stream uses. */
export function isValidStreamId(streamId: string): boolean {
  return STREAM_ID_PATTERN.test(streamId);
}
