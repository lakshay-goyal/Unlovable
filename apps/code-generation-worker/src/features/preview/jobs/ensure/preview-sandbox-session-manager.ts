import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import {
  STALE_SESSION_MESSAGE,
  SESSION_ERROR_MAX_CHARACTERS,
} from '@repo/utils/constants/services/code-generation-worker';

import { PreviewLockLostError } from '../../locking/preview-errors';

import { describeError } from './preview-error-message';
import { PreviewEventPublisher } from './preview-event-publisher';

import type { PreviewSessionRecord } from '../../sessions/preview-session-repository';
import type {
  EnsureJob,
  PreviewProcessorDependencies,
} from '@repo/shared-types/code-generation-worker/features/preview/jobs/ensure/preview-ensure-job-processor';
export class PreviewSandboxSessionManager {
  private readonly events: PreviewEventPublisher;

  constructor(private readonly dependencies: PreviewProcessorDependencies) {
    this.events = new PreviewEventPublisher(dependencies);
  }

  // Step 6
  async reuseResumeOrDiscardActiveSession(job: EnsureJob): Promise<void> {
    const session = await this.dependencies.sessionRepository.findActivePreviewSessionForProject(
      job.project.id
    );
    if (!session) return;

    if (session.sandboxId === null) {
      await this.keepOrFailSessionWithoutSandbox(job, session);
      return;
    }

    const state = await this.dependencies.sandboxGateway.getSandboxState(session.sandboxId);
    if (state === 'paused') {
      await this.events.publishPreviewStatus(job, {
        status: 'starting',
        legacyStatus: 'starting',
        message: 'Resuming your paused preview.',
        sandboxId: session.sandboxId,
      });
    }
    if (state !== 'missing') {
      const connection = await this.dependencies.sandboxGateway.connectToSandbox(session.sandboxId);
      if (connection === 'connected') {
        this.useSandbox(job, session, session.sandboxId, state === 'paused');
        logGenerationPipelineEvent(
          'info',
          state === 'paused'
            ? 'codegen.preview.ensure.sandbox_resumed'
            : 'codegen.preview.ensure.sandbox_reused',
          { jobId: job.context.jobId, projectId: job.project.id, sandboxId: session.sandboxId }
        );
        return;
      }
    }

    // The sandbox is gone (killed by E2B or by hand): close the session and start over.
    job.lock.throwIfLockWasLost();
    await this.dependencies.sessionRepository.markPreviewSessionStopped({
      sessionId: session.id,
      endedAt: this.dependencies.clock.now(),
    });
    job.progress.leftoverSandboxIds.push(session.sandboxId);
    logGenerationPipelineEvent('info', 'codegen.preview.ensure.sandbox_missing', {
      jobId: job.context.jobId,
      projectId: job.project.id,
      sandboxId: session.sandboxId,
    });
  }

  // A recent `creating` row belongs to a sandbox about to be created; an old one belongs to a crashed worker.
  private async keepOrFailSessionWithoutSandbox(
    job: EnsureJob,
    session: PreviewSessionRecord
  ): Promise<void> {
    const staleBeforeMs =
      this.dependencies.clock.now().getTime() - this.dependencies.configuration.previewLockTtlMs;
    if (session.startedAt.getTime() >= staleBeforeMs) {
      job.progress.session = session;
      return;
    }
    job.lock.throwIfLockWasLost();
    await this.dependencies.sessionRepository.markPreviewSessionFailed({
      sessionId: session.id,
      errorMessage: STALE_SESSION_MESSAGE,
      endedAt: this.dependencies.clock.now(),
    });
  }

  private useSandbox(
    job: EnsureJob,
    session: PreviewSessionRecord,
    sandboxId: string,
    wasSandboxJustStarted: boolean
  ): void {
    job.progress.session = session;
    job.progress.sandboxId = sandboxId;
    job.progress.wasSandboxReused = true;
    job.progress.wasSandboxJustStarted = wasSandboxJustStarted;
    job.lock.keepSandboxAlive(sandboxId);
  }

  // Step 7: returns false when E2B could not create the sandbox (already reported, no retry) or
  // the session was closed (user stop) while the sandbox was being created.
  async createSandboxForProject(job: EnsureJob): Promise<boolean> {
    await this.killLeftoverSandboxes(job);

    job.lock.throwIfLockWasLost();
    const session =
      job.progress.session ??
      (await this.dependencies.sessionRepository.insertCreatingPreviewSession({
        projectId: job.project.id,
        userId: job.payload.userId,
        templateAlias: job.templateAlias,
        now: this.dependencies.clock.now(),
      }));
    // An active row that already has a sandbox belongs to another worker (our lock expired and it
    // got in first); creating a second sandbox would orphan one of them.
    if (session.sandboxId !== null) throw new PreviewLockLostError(job.project.id);
    job.progress.session = session;

    await this.events.publishPreviewStatus(job, {
      status: 'creating',
      legacyStatus: 'creating',
      message: 'Creating a preview sandbox.',
      sandboxId: null,
    });

    let sandboxId: string;
    try {
      const created = await this.dependencies.sandboxGateway.createSandbox({
        templateAlias: job.templateAlias,
        metadata: { app: 'unlovable', projectId: job.project.id, sessionId: session.id },
        timeoutMs: this.dependencies.configuration.previewSandboxIdleTimeoutMs,
      });
      sandboxId = created.sandboxId;
    } catch (error) {
      // A failing provider is not retried: the next heartbeat or page open enqueues a fresh ensure.
      await this.reportSandboxCreateFailure(job, session, describeError(error));
      return false;
    }

    // Until its id is saved, only this job knows the new sandbox. A failure here, or a session
    // the user stopped meanwhile, kills it; otherwise it would run unowned until E2B's timeout.
    let isAttached: boolean;
    try {
      job.lock.throwIfLockWasLost();
      isAttached = await this.dependencies.sessionRepository.setPreviewSessionSandboxId({
        sessionId: session.id,
        sandboxId,
        now: this.dependencies.clock.now(),
      });
    } catch (error) {
      await this.killUnownedSandbox(job, sandboxId, 'attach_failed');
      throw error;
    }
    if (!isAttached) {
      await this.killUnownedSandbox(job, sandboxId, 'session_closed');
      return false;
    }
    job.progress.sandboxId = sandboxId;
    job.progress.wasSandboxJustStarted = true;
    job.lock.keepSandboxAlive(sandboxId);
    logGenerationPipelineEvent('info', 'codegen.preview.ensure.sandbox_created', {
      jobId: job.context.jobId,
      projectId: job.project.id,
      sessionId: session.id,
      sandboxId,
    });
    return true;
  }

  /** Kills a sandbox no session row points at; a failing kill is logged (E2B's timeout ends it). */
  private async killUnownedSandbox(
    job: EnsureJob,
    sandboxId: string,
    reason: 'attach_failed' | 'session_closed'
  ): Promise<void> {
    let result: string;
    try {
      result = await this.dependencies.sandboxGateway.killSandbox(sandboxId);
    } catch (error) {
      result = `kill_failed: ${describeError(error)}`;
    }
    logGenerationPipelineEvent('warn', 'codegen.preview.ensure.unowned_sandbox_killed', {
      jobId: job.context.jobId,
      projectId: job.project.id,
      sandboxId,
      reason,
      result,
    });
  }

  // At most one sandbox per project: kill what closed sessions left behind.
  private async killLeftoverSandboxes(job: EnsureJob): Promise<void> {
    for (const sandboxId of job.progress.leftoverSandboxIds) {
      const result = await this.dependencies.sandboxGateway.killSandbox(sandboxId);
      logGenerationPipelineEvent('info', 'codegen.preview.ensure.leftover_killed', {
        jobId: job.context.jobId,
        projectId: job.project.id,
        sandboxId,
        result,
      });
    }
  }

  private async reportSandboxCreateFailure(
    job: EnsureJob,
    session: PreviewSessionRecord,
    errorMessage: string
  ): Promise<void> {
    logGenerationPipelineEvent('error', 'codegen.preview.ensure.sandbox_create_failed', {
      jobId: job.context.jobId,
      projectId: job.project.id,
      sessionId: session.id,
    });
    const message = `Could not create a preview sandbox: ${errorMessage}`.slice(
      0,
      SESSION_ERROR_MAX_CHARACTERS
    );
    job.lock.throwIfLockWasLost();
    await this.dependencies.sessionRepository.markPreviewSessionFailed({
      sessionId: session.id,
      errorMessage: message,
      endedAt: this.dependencies.clock.now(),
    });
    await this.dependencies.publishProjectEventSafely({
      type: 'preview_failed',
      projectId: job.project.id,
      revisionId: job.targetRevisionId,
      message,
      willRepair: false,
      createdAt: this.dependencies.clock.now().toISOString(),
    });
    await this.dependencies.legacyMirror.mirrorSandboxError({
      projectId: job.project.id,
      workerName: job.context.workerName,
      sandboxId: null,
      templateAlias: job.templateAlias,
      message,
    });
  }
}
