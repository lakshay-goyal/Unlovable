/**
 * One keep-alive sweep over every preview session that has a sandbox (spec 09).
 * Extends sandboxes that are being built or watched, records the sandboxes E2B paused,
 * pauses abandoned ones and kills the ones paused too long. Called by the keep-alive loop.
 */
import { logPlanProcess } from '@repo/config/plans';

import type { ProjectStreamEvent } from '@repo/types';

import type { ServiceConfiguration } from '../../config/service-config';

import { decideKeepAliveActionForSession } from './keepalive-decision';
import {
  PRESENCE_PAUSED_MESSAGE,
  PRESENCE_STOPPED_MESSAGE,
  PRESENCE_SWEEP_BATCH_SIZE,
} from './presence-constants';
import type { Clock } from '@repo/types/pipeline-runtime/job-queue-types';
import type { SandboxGateway } from '@repo/types/codeGeneration/features/preview/sandbox-gateway';
import type {
  PresenceSessionRepository,
  PresenceSessionRow,
} from '@repo/types/codeGeneration/features/preview-presence/presence-session-repository';
import type {
  KeepAliveSweepResult,
  StopReason,
} from '@repo/types/codeGeneration/features/preview-presence/preview-keepalive-sweeper';

type PreviewKeepAliveSweeperDependencies = {
  presenceRepository: PresenceSessionRepository;
  sandboxGateway: SandboxGateway;
  publishProjectEventSafely: (event: ProjectStreamEvent) => Promise<void>;
  clock: Clock;
  configuration: Pick<
    ServiceConfiguration,
    'previewPresenceWindowMs' | 'previewSandboxIdleTimeoutMs' | 'previewPausedKillAfterMs'
  >;
};

export class PreviewKeepAliveSweeper {
  constructor(private readonly dependencies: PreviewKeepAliveSweeperDependencies) {}

  async runOneKeepAliveSweep(): Promise<KeepAliveSweepResult> {
    // Step 1: read the sessions that own a sandbox.
    const now = this.dependencies.clock.now();
    const sessions =
      await this.dependencies.presenceRepository.listSessionsWithSandbox(PRESENCE_SWEEP_BATCH_SIZE);
    const result: KeepAliveSweepResult = {
      sessionsChecked: sessions.length,
      extended: 0,
      paused: 0,
      stopped: 0,
      failed: 0,
    };

    // Step 2: one session at a time, so one E2B failure never blocks the others (R7).
    for (const session of sessions) {
      try {
        await this.handleOneSession(session, now, result);
      } catch (error) {
        result.failed += 1;
        logPlanProcess('error', 'codegen.presence.sweep.session_failed', {
          sessionId: session.id,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    // Step 3: report what happened.
    logPlanProcess('info', 'codegen.presence.sweep.completed', result);
    return result;
  }

  private async handleOneSession(
    session: PresenceSessionRow,
    now: Date,
    result: KeepAliveSweepResult
  ): Promise<void> {
    const { configuration } = this.dependencies;
    const action = decideKeepAliveActionForSession({
      session,
      now,
      presenceWindowMs: configuration.previewPresenceWindowMs,
      sandboxIdleTimeoutMs: configuration.previewSandboxIdleTimeoutMs,
      pausedKillAfterMs: configuration.previewPausedKillAfterMs,
    });

    switch (action) {
      case 'extend_because_server_is_building':
      case 'extend_because_user_is_present':
        return this.extendSandboxOfSession(session, now, result);
      case 'check_whether_sandbox_paused':
        return this.pauseAbandonedSession(session, now, result);
      case 'kill_because_paused_too_long':
        await this.dependencies.sandboxGateway.killSandbox(session.sandboxId);
        return this.stopSessionBecauseSandboxIsGone(session, now, 'paused_too_long', result);
      case 'wait_for_automatic_pause':
      case 'leave_paused_session_alone':
        return;
    }
  }

  private async extendSandboxOfSession(
    session: PresenceSessionRow,
    now: Date,
    result: KeepAliveSweepResult
  ): Promise<void> {
    const extension = await this.dependencies.sandboxGateway.extendSandboxTimeout(
      session.sandboxId,
      this.dependencies.configuration.previewSandboxIdleTimeoutMs
    );
    if (extension === 'missing') {
      return this.stopSessionBecauseSandboxIsGone(session, now, 'missing', result);
    }
    result.extended += 1;
  }

  private async pauseAbandonedSession(
    session: PresenceSessionRow,
    now: Date,
    result: KeepAliveSweepResult
  ): Promise<void> {
    const { sandboxGateway } = this.dependencies;
    const state = await sandboxGateway.getSandboxState(session.sandboxId);
    if (state === 'paused') return this.recordSessionAsPaused(session, now, result);
    if (state === 'missing') {
      return this.stopSessionBecauseSandboxIsGone(session, now, 'missing', result);
    }

    // The sandbox still runs although nobody watches it: pause it ourselves.
    const pauseResult = await sandboxGateway.pauseSandbox(session.sandboxId);
    if (pauseResult === 'paused') return this.recordSessionAsPaused(session, now, result);
    return this.stopSessionBecauseSandboxIsGone(session, now, 'missing', result);
  }

  private async recordSessionAsPaused(
    session: PresenceSessionRow,
    now: Date,
    result: KeepAliveSweepResult
  ): Promise<void> {
    const moved = await this.dependencies.presenceRepository.markPreviewSessionPaused({
      sessionId: session.id,
      pausedAt: now,
    });
    if (!moved) return; // another replica recorded the pause first (E10)

    await this.publishPreviewStatus(session, now, 'paused', PRESENCE_PAUSED_MESSAGE);
    logPlanProcess('info', 'codegen.presence.session.paused', { sessionId: session.id });
    result.paused += 1;
  }

  private async stopSessionBecauseSandboxIsGone(
    session: PresenceSessionRow,
    now: Date,
    reason: StopReason,
    result: KeepAliveSweepResult
  ): Promise<void> {
    const moved = await this.dependencies.presenceRepository.markPreviewSessionStopped({
      sessionId: session.id,
      endedAt: now,
    });
    if (!moved) return; // another replica or a user stop got there first

    await this.publishPreviewStatus(session, now, 'stopped', PRESENCE_STOPPED_MESSAGE);
    logPlanProcess('info', 'codegen.presence.session.stopped', { sessionId: session.id, reason });
    result.stopped += 1;
  }

  private async publishPreviewStatus(
    session: PresenceSessionRow,
    now: Date,
    status: 'paused' | 'stopped',
    message: string
  ): Promise<void> {
    await this.dependencies.publishProjectEventSafely({
      type: 'preview_status',
      projectId: session.projectId,
      revisionId: session.revisionId,
      status,
      message,
      createdAt: now.toISOString(),
    });
  }
}
