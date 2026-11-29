import type { PresenceSessionRow } from './presence-session-repository';

export type KeepAliveAction =
  | 'extend_because_server_is_building'
  | 'extend_because_user_is_present'
  | 'wait_for_automatic_pause'
  | 'check_whether_sandbox_paused'
  | 'kill_because_paused_too_long'
  | 'leave_paused_session_alone';

export type KeepAliveDecisionInput = {
  session: PresenceSessionRow;
  now: Date;
  presenceWindowMs: number;
  sandboxIdleTimeoutMs: number;
  pausedKillAfterMs: number;
};
