import { describe, expect, test } from 'bun:test';
import {
  decideWhetherToSendHeartbeat,
  DEFAULT_PREVIEW_HEARTBEAT_INTERVAL_MS,
  readNextHeartbeatDelay,
} from 'web/features/playground/utils/preview-presence.ts';

import type { PreviewHeartbeatResponseData } from '@repo/shared-types';

const NOW_MS = 1_800_000_000_000;

function heartbeatResponse(nextHeartbeatInMs: number): PreviewHeartbeatResponseData {
  return { preview: null, action: 'none', nextHeartbeatInMs };
}

describe('decideWhetherToSendHeartbeat', () => {
  // TP05 (R6, E6)
  test('TP05 a hidden tab never sends a heartbeat, even if one is long overdue', () => {
    expect(
      decideWhetherToSendHeartbeat({
        visibilityState: 'hidden',
        lastHeartbeatSentAtMs: null,
        nowMs: NOW_MS,
        nextHeartbeatInMs: 30_000,
      })
    ).toBe(false);
    expect(
      decideWhetherToSendHeartbeat({
        visibilityState: 'hidden',
        lastHeartbeatSentAtMs: NOW_MS - 10 * 60_000,
        nowMs: NOW_MS,
        nextHeartbeatInMs: 30_000,
      })
    ).toBe(false);
  });

  // TP05 (R6, E6)
  test('TP05 a visible tab that has never sent a heartbeat sends one immediately', () => {
    expect(
      decideWhetherToSendHeartbeat({
        visibilityState: 'visible',
        lastHeartbeatSentAtMs: null,
        nowMs: NOW_MS,
        nextHeartbeatInMs: 30_000,
      })
    ).toBe(true);
  });

  // TP05 (R6)
  test('TP05 a visible tab waits until the full interval has passed since the last heartbeat', () => {
    expect(
      decideWhetherToSendHeartbeat({
        visibilityState: 'visible',
        lastHeartbeatSentAtMs: NOW_MS - 29_000,
        nowMs: NOW_MS,
        nextHeartbeatInMs: 30_000,
      })
    ).toBe(false);
    expect(
      decideWhetherToSendHeartbeat({
        visibilityState: 'visible',
        lastHeartbeatSentAtMs: NOW_MS - 30_000,
        nowMs: NOW_MS,
        nextHeartbeatInMs: 30_000,
      })
    ).toBe(true);
  });
});

describe('readNextHeartbeatDelay', () => {
  // TP06 (R6, E7)
  test('TP06 a missing heartbeat response falls back to the 30 second default', () => {
    expect(DEFAULT_PREVIEW_HEARTBEAT_INTERVAL_MS).toBe(30_000);
    expect(readNextHeartbeatDelay(null)).toBe(30_000);
  });

  // TP06 (R6, E7)
  test('TP06 a server delay below 5 seconds is raised to the 5 second floor', () => {
    expect(readNextHeartbeatDelay(heartbeatResponse(1_000))).toBe(5_000);
  });

  // TP06 (R6)
  test('TP06 a server delay above the floor is used as given', () => {
    expect(readNextHeartbeatDelay(heartbeatResponse(45_000))).toBe(45_000);
  });
});

describe('edge cases found before implementation', () => {
  // TP09 (R6, E7)
  test('TP09 a missing, NaN or non-number server delay falls back to the 30 second default', () => {
    expect(
      readNextHeartbeatDelay({
        preview: null,
        action: 'none',
      } as unknown as PreviewHeartbeatResponseData)
    ).toBe(30_000);
    expect(readNextHeartbeatDelay(heartbeatResponse(Number.NaN))).toBe(30_000);
    expect(
      readNextHeartbeatDelay({
        preview: null,
        action: 'none',
        nextHeartbeatInMs: '30000',
      } as unknown as PreviewHeartbeatResponseData)
    ).toBe(30_000);
  });

  // TP09 (R6, E7)
  test('TP09 a zero or negative server delay is raised to the 5 second floor, not the default', () => {
    expect(readNextHeartbeatDelay(heartbeatResponse(0))).toBe(5_000);
    expect(readNextHeartbeatDelay(heartbeatResponse(-1))).toBe(5_000);
  });

  // TP10 (R6)
  test('TP10 a visible tab sends a heartbeat when the clock moved back before the last one', () => {
    expect(
      decideWhetherToSendHeartbeat({
        visibilityState: 'visible',
        lastHeartbeatSentAtMs: NOW_MS,
        nowMs: NOW_MS - 100_000,
        nextHeartbeatInMs: 30_000,
      })
    ).toBe(true);
  });
});
