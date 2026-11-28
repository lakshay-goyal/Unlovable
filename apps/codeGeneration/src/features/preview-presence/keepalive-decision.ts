/**
 * Decides what the keep-alive sweep should do with one preview session (spec 09).
 * Pure function: no database, no E2B, no clock. The sweeper only carries out the answer.
 */
import type { PresenceSessionRow } from './presence-session-repository';

export type KeepAliveAction =
  | 'extend_because_server_is_building'
  | 'extend_because_user_is_present'
  | 'wait_for_automatic_pause'
  | 'check_whether_sandbox_paused'
  | 'kill_because_paused_too_long'
  | 'leave_paused_session_alone';

type KeepAliveDecisionInput = {
  session: PresenceSessionRow;
  now: Date;
  presenceWindowMs: number;
  sandboxIdleTimeoutMs: number;
  pausedKillAfterMs: number;
};

function millisecondsSince(moment: Date, now: Date): number {
  return now.getTime() - moment.getTime();
}

function hasUserSentHeartbeatRecently(input: KeepAliveDecisionInput): boolean {
  const { lastHeartbeatAt } = input.session;
  if (lastHeartbeatAt === null) return false;
  return millisecondsSince(lastHeartbeatAt, input.now) <= input.presenceWindowMs;
}

function hasSessionBeenIdleLongerThanPauseThreshold(input: KeepAliveDecisionInput): boolean {
  const { session } = input;
  const lastSeenAt = session.lastHeartbeatAt ?? session.readyAt ?? session.updatedAt;
  const pauseThresholdMs = input.sandboxIdleTimeoutMs + input.presenceWindowMs;
  return millisecondsSince(lastSeenAt, input.now) > pauseThresholdMs;
}

function hasSessionBeenPausedTooLong(input: KeepAliveDecisionInput): boolean {
  const pausedSince = input.session.pausedAt ?? input.session.updatedAt;
  return millisecondsSince(pausedSince, input.now) > input.pausedKillAfterMs;
}

export function decideKeepAliveActionForSession(input: KeepAliveDecisionInput): KeepAliveAction {
  const { status } = input.session;

  // Row "creating | always": the server is still building the sandbox.
  if (status === 'creating') return 'extend_because_server_is_building';

  if (status === 'ready') {
    // Row "ready | now − lastHeartbeatAt ≤ presenceWindowMs".
    if (hasUserSentHeartbeatRecently(input)) return 'extend_because_user_is_present';
    // Row "ready | absent, now − lastSeen > sandboxIdleTimeoutMs + presenceWindowMs".
    if (hasSessionBeenIdleLongerThanPauseThreshold(input)) return 'check_whether_sandbox_paused';
    // Row "ready | absent, now − lastSeen ≤ sandboxIdleTimeoutMs + presenceWindowMs".
    return 'wait_for_automatic_pause';
  }

  // Row "paused | now − (pausedAt ?? updatedAt) > pausedKillAfterMs".
  if (hasSessionBeenPausedTooLong(input)) return 'kill_because_paused_too_long';
  // Row "paused | otherwise".
  return 'leave_paused_session_alone';
}
