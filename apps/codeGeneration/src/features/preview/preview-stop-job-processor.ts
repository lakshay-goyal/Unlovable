/**
 * One `preview.stop` job: kill the project's preview sandbox, close its session and tell
 * listeners. A sandbox E2B already removed counts as killed.
 */
import { logPlanProcess } from '@repo/config/plans';

import { PreviewJobLock } from './preview-job-lock';

import type { PreviewProcessorDependencies } from './preview-ensure-job-processor';
import type { PreviewStopJobPayload } from '@repo/types';
import type { JobHandlerContext } from '@repo/types/pipeline-runtime/job-queue-types';

const STOPPED_MESSAGE = 'The preview was stopped.';

export class PreviewStopJobProcessor {
  constructor(private readonly dependencies: PreviewProcessorDependencies) {}

  async processStopJob(payload: PreviewStopJobPayload, context: JobHandlerContext): Promise<void> {
    // Step 1: one worker per project at a time; busy → the queue retries later.
    const lock = await PreviewJobLock.acquireOrThrow({
      projectId: payload.projectId,
      logStagePrefix: 'codegen.preview.stop',
      context,
      dependencies: this.dependencies,
    });
    // Step 2: whatever happens below, stop the keep-alive and free the lock.
    try {
      await this.stopActivePreview(payload, context, lock);
    } finally {
      await lock.release();
    }
  }

  private async stopActivePreview(
    payload: PreviewStopJobPayload,
    context: JobHandlerContext,
    lock: PreviewJobLock
  ): Promise<void> {
    const { sessionRepository, sandboxGateway, clock } = this.dependencies;
    // Step 3: nothing running → nothing to stop.
    const session = await sessionRepository.findActivePreviewSessionForProject(payload.projectId);
    if (!session) {
      logPlanProcess('info', 'codegen.preview.stop.done', {
        projectId: payload.projectId,
        hadSession: false,
      });
      return;
    }

    // Step 4: kill the sandbox; `missing` means E2B already removed it.
    if (session.sandboxId) await sandboxGateway.killSandbox(session.sandboxId);

    // Step 5: close the session and tell listeners.
    lock.throwIfLockWasLost();
    await sessionRepository.markPreviewSessionStopped({
      sessionId: session.id,
      endedAt: clock.now(),
    });
    await this.dependencies.publishProjectEventSafely({
      type: 'preview_status',
      projectId: payload.projectId,
      revisionId: session.revisionId,
      status: 'stopped',
      message: STOPPED_MESSAGE,
      createdAt: clock.now().toISOString(),
    });
    await this.dependencies.legacyMirror.mirrorSandboxStatus({
      projectId: payload.projectId,
      workerName: context.workerName,
      status: 'stopped',
      message: STOPPED_MESSAGE,
      sandboxId: session.sandboxId,
      templateAlias: session.templateAlias,
      port: null,
    });
    logPlanProcess('info', 'codegen.preview.stop.done', {
      projectId: payload.projectId,
      hadSession: true,
    });
  }
}
