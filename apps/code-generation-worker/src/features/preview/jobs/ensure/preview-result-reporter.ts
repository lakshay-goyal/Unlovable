import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { PREVIEW_STDERR_TAIL_MAX_CHARACTERS } from '@repo/utils/constants/generation/preview';
import {
  NO_RESPONSE_MESSAGE,
  UP_WITH_ERRORS_MESSAGE,
  SESSION_ERROR_MAX_CHARACTERS,
} from '@repo/utils/constants/services/code-generation-worker';

import { describeError } from './preview-error-message';
import { PreviewEventPublisher } from './preview-event-publisher';
import { PreviewRepairScheduler } from './preview-repair-scheduler';

import type { PreviewSessionRecord } from '../../sessions/preview-session-repository';
import type {
  EnsureJob,
  PreviewProcessorDependencies,
} from '@repo/shared-types/code-generation-worker/features/preview/jobs/ensure/preview-ensure-job-processor';

export class PreviewResultReporter {
  private readonly events: PreviewEventPublisher;
  private readonly repairs: PreviewRepairScheduler;

  constructor(private readonly dependencies: PreviewProcessorDependencies) {
    this.events = new PreviewEventPublisher(dependencies);
    this.repairs = new PreviewRepairScheduler(dependencies);
  }

  // Step 13
  async reportHealthyPreview(job: EnsureJob, targetRevisionId: string): Promise<void> {
    job.lock.throwIfLockWasLost();
    const previewUrl = await this.markSessionReady(job, targetRevisionId);
    await this.dependencies.sessionRepository.updateRevisionBuildStatus({
      revisionId: targetRevisionId,
      buildStatus: 'passing',
    });
    await this.events.publishPreviewReady(job, targetRevisionId, previewUrl);
  }

  // Step 14
  async reportUnhealthyPreviewAndMaybeRepair(
    job: EnsureJob,
    targetRevisionId: string,
    verdict: 'up' | 'down'
  ): Promise<void> {
    job.lock.throwIfLockWasLost();
    const errorText =
      [job.devServer.readStderrTail(), job.progress.installOutput]
        .filter(Boolean)
        .join('\n')
        .slice(-PREVIEW_STDERR_TAIL_MAX_CHARACTERS) || NO_RESPONSE_MESSAGE;
    await this.dependencies.sessionRepository.updateRevisionBuildStatus({
      revisionId: targetRevisionId,
      buildStatus: 'failing',
    });
    const willRepair = await this.repairs.tryStartRepairTurn(job, targetRevisionId, errorText);

    job.lock.throwIfLockWasLost();
    if (verdict === 'up') {
      // Reachable but erroring: keep the URL so the user sees the in-app error overlay.
      const previewUrl = await this.markSessionReady(job, targetRevisionId, UP_WITH_ERRORS_MESSAGE);
      await this.events.publishPreviewReady(
        job,
        targetRevisionId,
        previewUrl,
        UP_WITH_ERRORS_MESSAGE
      );
      await this.events.publishPreviewFailed(
        job,
        targetRevisionId,
        UP_WITH_ERRORS_MESSAGE,
        willRepair
      );
      return;
    }

    const sessionError = errorText.slice(0, SESSION_ERROR_MAX_CHARACTERS);
    // A failed session is never reused, so its sandbox must go too (at most one per project, R8).
    await this.killSandboxOfFailedSession(job, this.requireSandboxId(job));
    await this.dependencies.sessionRepository.markPreviewSessionFailed({
      sessionId: this.requireSession(job).id,
      errorMessage: sessionError,
      endedAt: this.dependencies.clock.now(),
    });
    await this.events.publishPreviewFailed(job, targetRevisionId, sessionError, willRepair);
    await this.dependencies.legacyMirror.mirrorSandboxError({
      projectId: job.project.id,
      workerName: job.context.workerName,
      sandboxId: job.progress.sandboxId,
      templateAlias: job.templateAlias,
      message: sessionError,
    });
  }

  private async killSandboxOfFailedSession(job: EnsureJob, sandboxId: string): Promise<void> {
    try {
      const result = await this.dependencies.sandboxGateway.killSandbox(sandboxId);
      logGenerationPipelineEvent('info', 'codegen.preview.ensure.failed_sandbox_killed', {
        jobId: job.context.jobId,
        projectId: job.project.id,
        sandboxId,
        result,
      });
    } catch (error) {
      // Best effort: the session is failed either way, and E2B pauses the sandbox when idle.
      logGenerationPipelineEvent('warn', 'codegen.preview.ensure.failed_sandbox_kill_failed', {
        jobId: job.context.jobId,
        projectId: job.project.id,
        sandboxId,
        error: describeError(error),
      });
    }
  }

  /** Marks the session ready at the target revision and returns its preview URL. */
  private async markSessionReady(
    job: EnsureJob,
    targetRevisionId: string,
    errorMessage: string | null = null
  ): Promise<string> {
    const previewUrl = `https://${job.progress.previewHost}`;
    await this.dependencies.sessionRepository.markPreviewSessionReady({
      sessionId: this.requireSession(job).id,
      revisionId: targetRevisionId,
      previewUrl,
      port: job.template.port,
      packageJsonSha256: job.progress.packageJsonSha256ToRecord,
      readyAt: this.dependencies.clock.now(),
      errorMessage,
    });
    return previewUrl;
  }

  private requireSandboxId(job: EnsureJob): string {
    if (!job.progress.sandboxId) {
      throw new Error(`The preview job for project ${job.project.id} has no sandbox yet.`);
    }
    return job.progress.sandboxId;
  }

  private requireSession(job: EnsureJob): PreviewSessionRecord {
    if (!job.progress.session) {
      throw new Error(`The preview job for project ${job.project.id} has no preview session.`);
    }
    return job.progress.session;
  }
}
