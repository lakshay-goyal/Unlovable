import type { PreviewHeartbeatResponseData } from '@repo/shared-types';

export const DEFAULT_PREVIEW_HEARTBEAT_INTERVAL_MS = 30_000;
export const MINIMUM_PREVIEW_HEARTBEAT_INTERVAL_MS = 5_000;

export function decideWhetherToSendHeartbeat(input: {
  visibilityState: 'visible' | 'hidden';
  lastHeartbeatSentAtMs: number | null;
  nowMs: number;
  nextHeartbeatInMs: number;
}): boolean {
  if (input.visibilityState !== 'visible') {
    return false;
  }

  if (input.lastHeartbeatSentAtMs === null) {
    return true;
  }

  const clockMovedBack = input.nowMs < input.lastHeartbeatSentAtMs;

  if (clockMovedBack) {
    return true;
  }

  return input.nowMs - input.lastHeartbeatSentAtMs >= input.nextHeartbeatInMs;
}

export function readNextHeartbeatDelay(response: PreviewHeartbeatResponseData | null): number {
  const serverDelay: unknown = response?.nextHeartbeatInMs;

  if (typeof serverDelay !== 'number' || !Number.isFinite(serverDelay)) {
    return DEFAULT_PREVIEW_HEARTBEAT_INTERVAL_MS;
  }

  return Math.max(serverDelay, MINIMUM_PREVIEW_HEARTBEAT_INTERVAL_MS);
}
