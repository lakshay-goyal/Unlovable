import { RevisionNotFoundError } from '@repo/project-revisions';
import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { PREVIEW_STDERR_TAIL_MAX_CHARACTERS } from '@repo/utils/constants/generation/preview';

import {
  calculatePackageJsonSha256,
  calculatePreviewFileChanges,
  hasBuildConfigChange,
} from '../../sandbox/preview-file-sync';

import { PreviewEventPublisher } from './preview-event-publisher';

import type {
  EnsureJob,
  PreviewProcessorDependencies,
} from '@repo/shared-types/code-generation-worker/features/preview/jobs/ensure/preview-ensure-job-processor';
import type { DevServerProbeVerdict } from '@repo/shared-types/code-generation-worker/features/preview/sandbox/dev-server-controller';
import type { RevisionFile } from '@repo/shared-types/project-revisions/revision-types';

export class PreviewRevisionSynchronizer {
  private readonly events: PreviewEventPublisher;

  constructor(private readonly dependencies: PreviewProcessorDependencies) {
    this.events = new PreviewEventPublisher(dependencies);
  }

  // Step 9: returns the target revision's files for the install step.
  async applyRevisionFilesToSandbox(
    job: EnsureJob,
    targetRevisionId: string
  ): Promise<RevisionFile[]> {
    const sandboxId = this.requireSandboxId(job);
    const targetFiles = await this.dependencies.revisionStore.loadRevisionFiles({
      projectId: job.project.id,
      revisionId: targetRevisionId,
    });
    const previousFiles = await this.loadFilesTheSandboxShows(job);
    const changes = calculatePreviewFileChanges({
      previousFiles,
      targetFiles,
      appDirectory: job.template.appDir,
    });

    job.progress.didChangeBuildConfig = hasBuildConfigChange(changes, job.template.appDir);
    const changedFileCount = changes.filesToWrite.length + changes.pathsToDelete.length;
    if (changedFileCount > 0) {
      await this.events.publishPreviewStatus(job, {
        status: 'applying',
        legacyStatus: 'syncing',
        message: `Updating ${changedFileCount} files in the preview.`,
        sandboxId,
      });
      await this.dependencies.sandboxGateway.writeFiles(sandboxId, changes.filesToWrite);
      await this.dependencies.sandboxGateway.deleteFiles(sandboxId, changes.pathsToDelete);
    }
    logGenerationPipelineEvent('info', 'codegen.preview.ensure.files_applied', {
      jobId: job.context.jobId,
      projectId: job.project.id,
      written: changes.filesToWrite.length,
      deleted: changes.pathsToDelete.length,
    });
    return targetFiles;
  }

  // A reused sandbox only needs the diff; a new one (or an unknown old revision) gets every file.
  private async loadFilesTheSandboxShows(job: EnsureJob): Promise<RevisionFile[] | null> {
    const shownRevisionId = job.progress.session?.revisionId ?? null;
    if (!job.progress.wasSandboxReused || shownRevisionId === null) return null;
    try {
      return await this.dependencies.revisionStore.loadRevisionFiles({
        projectId: job.project.id,
        revisionId: shownRevisionId,
      });
    } catch (error) {
      if (!(error instanceof RevisionNotFoundError)) throw error;
      // Writing every file is always correct, only slower.
      logGenerationPipelineEvent('warn', 'codegen.preview.ensure.previous_revision_missing', {
        jobId: job.context.jobId,
        projectId: job.project.id,
        revisionId: shownRevisionId,
      });
      return null;
    }
  }

  // Step 10
  async installDependenciesWhenPackageJsonChanged(
    job: EnsureJob,
    targetFiles: RevisionFile[]
  ): Promise<void> {
    const sandboxId = this.requireSandboxId(job);
    const previousSha256 = job.progress.session?.packageJsonSha256 ?? null;
    const targetSha256 = calculatePackageJsonSha256(targetFiles);
    if (targetSha256 !== null && targetSha256 === previousSha256) {
      job.progress.packageJsonSha256ToRecord = targetSha256;
      logGenerationPipelineEvent('info', 'codegen.preview.ensure.install_skipped', {
        jobId: job.context.jobId,
        projectId: job.project.id,
      });
      return;
    }

    await this.events.publishPreviewStatus(job, {
      status: 'installing',
      legacyStatus: 'installing',
      message: 'Installing dependencies because package.json changed.',
      sandboxId,
    });
    const result = await this.dependencies.sandboxGateway.runCommand(sandboxId, {
      command: job.template.installCommand,
      cwd: job.template.appDir,
      timeoutMs: this.dependencies.configuration.previewInstallTimeoutMs,
    });
    job.progress.didInstall = true;
    if (result.exitCode === 0) {
      job.progress.packageJsonSha256ToRecord = targetSha256;
      return;
    }
    // Keep the old fingerprint so the next ensure installs again; the output feeds the repair.
    job.progress.packageJsonSha256ToRecord = previousSha256;
    job.progress.installOutput = (result.stderr + result.stdout).slice(
      -PREVIEW_STDERR_TAIL_MAX_CHARACTERS
    );
    logGenerationPipelineEvent('warn', 'codegen.preview.ensure.install_failed', {
      jobId: job.context.jobId,
      projectId: job.project.id,
      exitCode: result.exitCode,
    });
  }

  // Step 11: otherwise trust the dev server's hot reload after the file writes.
  async restartDevServerWhenNeeded(job: EnsureJob): Promise<void> {
    const sandboxId = this.requireSandboxId(job);
    const previewHost = await this.dependencies.sandboxGateway.getPreviewHost(
      sandboxId,
      job.template.port
    );
    job.progress.previewHost = previewHost;
    // A ready session with an error message was last probed `up`: its previous probe was not healthy.
    const wasPreviousProbeHealthy =
      job.progress.session?.status === 'ready' && job.progress.session.errorMessage === null;
    const isRestartNeeded =
      job.progress.wasSandboxJustStarted ||
      job.progress.didInstall ||
      job.progress.didChangeBuildConfig ||
      !wasPreviousProbeHealthy;
    if (!isRestartNeeded) return;
    await this.restartDevServer(job, previewHost);
  }

  private async restartDevServer(job: EnsureJob, previewHost: string): Promise<void> {
    const sandboxId = this.requireSandboxId(job);
    await this.events.publishPreviewStatus(job, {
      status: 'starting',
      legacyStatus: 'starting',
      message: 'Starting the preview server.',
      sandboxId,
    });
    await job.devServer.restartDevServer({ sandboxId, template: job.template, previewHost });
    job.progress.didRestartDevServer = true;
  }

  // Steps 11–12: without a restart in this job there is no stderr to explain a broken preview,
  // and a hot reload may have left the server stuck, so an unhealthy verdict earns one restart.
  async probeAndRestartOnceWhenUnhealthy(job: EnsureJob): Promise<DevServerProbeVerdict> {
    const verdict = await this.probe(job);
    if (verdict === 'healthy' || job.progress.didRestartDevServer) return verdict;
    logGenerationPipelineEvent('info', 'codegen.preview.ensure.restart_after_unhealthy_probe', {
      jobId: job.context.jobId,
      projectId: job.project.id,
      verdict,
    });
    await this.restartDevServer(job, this.requirePreviewHost(job));
    return this.probe(job);
  }

  // Step 12
  private async probe(job: EnsureJob): Promise<DevServerProbeVerdict> {
    const verdict = await job.devServer.probeDevServer({
      sandboxId: this.requireSandboxId(job),
      template: job.template,
      timeoutMs: this.dependencies.configuration.previewProbeTimeoutMs,
    });
    logGenerationPipelineEvent('info', 'codegen.preview.ensure.probe_result', {
      jobId: job.context.jobId,
      projectId: job.project.id,
      verdict,
    });
    return verdict;
  }

  private requireSandboxId(job: EnsureJob): string {
    if (!job.progress.sandboxId) {
      throw new Error(`The preview job for project ${job.project.id} has no sandbox yet.`);
    }
    return job.progress.sandboxId;
  }

  private requirePreviewHost(job: EnsureJob): string {
    if (!job.progress.previewHost) {
      throw new Error(`The preview job for project ${job.project.id} has no preview host yet.`);
    }
    return job.progress.previewHost;
  }
}
