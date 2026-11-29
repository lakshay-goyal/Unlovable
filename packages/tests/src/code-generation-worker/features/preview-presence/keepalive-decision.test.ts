import { describe, expect, test } from 'bun:test';
import { decideKeepAliveActionForSession } from 'code-generation-worker/src/features/preview-presence/keepalive-decision.ts';

import type { PresenceSessionRow } from '@repo/shared-types/code-generation-worker/features/preview-presence/presence-session-repository';

const now = new Date('2026-11-28T12:00:00.000Z');
const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

const timing = {
  presenceWindowMs: 90 * SECOND,
  sandboxIdleTimeoutMs: 5 * MINUTE,
  pausedKillAfterMs: 24 * HOUR,
};

function ago(milliseconds: number): Date {
  return new Date(now.getTime() - milliseconds);
}

function session(overrides: Partial<PresenceSessionRow>): PresenceSessionRow {
  return {
    id: 'session-1',
    projectId: 'project-1',
    userId: 'user-1',
    revisionId: 'revision-1',
    sandboxId: 'sandbox-1',
    status: 'ready',
    lastHeartbeatAt: null,
    readyAt: null,
    pausedAt: null,
    updatedAt: ago(2 * HOUR),
    ...overrides,
  };
}

function decide(overrides: Partial<PresenceSessionRow>) {
  return decideKeepAliveActionForSession({ session: session(overrides), now, ...timing });
}

describe('decideKeepAliveActionForSession', () => {
  // TP01 (R2)
  test('TP01 a session the server is still building is always extended', () => {
    expect(decide({ status: 'creating' })).toBe('extend_because_server_is_building');
    expect(decide({ status: 'creating', lastHeartbeatAt: ago(3 * HOUR) })).toBe(
      'extend_because_server_is_building'
    );
  });

  // TP02 (R3, E1)
  test('TP02 a ready session with a heartbeat 60 s ago is kept alive because the user is present', () => {
    expect(decide({ lastHeartbeatAt: ago(60 * SECOND) })).toBe('extend_because_user_is_present');
    // The window is inclusive: exactly 90 s ago still counts as present.
    expect(decide({ lastHeartbeatAt: ago(90 * SECOND) })).toBe('extend_because_user_is_present');
  });

  // TP03 (R4, R6)
  test('TP03 an absent user waits for the automatic pause, then the sandbox is checked', () => {
    expect(decide({ lastHeartbeatAt: ago(3 * MINUTE) })).toBe('wait_for_automatic_pause');
    expect(decide({ lastHeartbeatAt: ago(7 * MINUTE) })).toBe('check_whether_sandbox_paused');
  });

  test('TP03 a ready session that never got a heartbeat is timed from readyAt, else updatedAt', () => {
    expect(decide({ readyAt: ago(3 * MINUTE) })).toBe('wait_for_automatic_pause');
    expect(decide({ readyAt: ago(7 * MINUTE) })).toBe('check_whether_sandbox_paused');
    expect(decide({ readyAt: null, updatedAt: ago(3 * MINUTE) })).toBe('wait_for_automatic_pause');
    expect(decide({ readyAt: null, updatedAt: ago(7 * MINUTE) })).toBe(
      'check_whether_sandbox_paused'
    );
  });

  // TP04 (R5, R6)
  test('TP04 a session paused 25 h ago is killed; one paused 1 h ago is left alone', () => {
    expect(decide({ status: 'paused', pausedAt: ago(25 * HOUR) })).toBe(
      'kill_because_paused_too_long'
    );
    expect(decide({ status: 'paused', pausedAt: ago(1 * HOUR) })).toBe(
      'leave_paused_session_alone'
    );
    // Without pausedAt the pause is timed from updatedAt.
    expect(decide({ status: 'paused', pausedAt: null, updatedAt: ago(25 * HOUR) })).toBe(
      'kill_because_paused_too_long'
    );
  });
});
