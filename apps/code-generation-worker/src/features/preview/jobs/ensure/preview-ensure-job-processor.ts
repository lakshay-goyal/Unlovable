import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { getCodegenPreviewTemplate } from '@repo/utils/constants/generation/codegen';
import { PREVIEW_UNSUPPORTED_STACK_MESSAGE } from '@repo/utils/constants/generation/preview';

import { getSandboxTemplateAlias } from '../../../code-generation/sandbox/starter-files';
import { PreviewJobLock } from '../../locking/preview-job-lock';

import { PreviewResultReporter } from './preview-result-reporter';
import { PreviewRevisionSynchronizer } from './preview-revision-synchronizer';
import { PreviewSandboxSessionManager } from './preview-sandbox-session-manager';

import type { ProjectRecord } from '../../../turns/turn-repository';
import type { PreviewEnsureJobPayload, TechStack } from '@repo/shared-types';
import type {
  EnsureJob,
  PreviewProcessorDependencies,
} from '@repo/shared-types/code-generation-worker/features/preview/jobs/ensure/preview-ensure-job-processor';
import type { JobHandlerContext } from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';
import type { CodegenPreviewTemplate } from '@repo/shared-types/service-integrations/constants/codegen';
export class PreviewEnsureJobProcessor {
  private readonly sessions: PreviewSandboxSessionManager;
  private readonly revisionSync: PreviewRevisionSynchronizer;
  private readonly results: PreviewResultReporter;

  constructor(private readonly dependencies: PreviewProcessorDependencies) {
    this.sessions = new PreviewSandboxSessionManager(dependencies);
    this.revisionSync = new PreviewRevisionSynchronizer(dependencies);
    this.results = new PreviewResultReporter(dependencies);
  }

  async processEnsureJob(
    payload: PreviewEnsureJobPayload,
    context: JobHandlerContext
  ): Promise<void> {
    logGenerationPipelineEvent('info', 'codegen.preview.ensure.start', {
      projectId: payload.projectId,
      jobId: context.jobId,
      revisionId: payload.revisionId,
    });
    // Step 1: one worker per project at a time; busy → the queue retries later.
    const lock = await PreviewJobLock.acquireOrThrow({
      projectId: payload.projectId,
      logStagePrefix: 'codegen.preview.ensure',
      context,
      dependencies: this.dependencies,
    });
    // Step 2: whatever happens below, stop the keep-alive and free the lock.
    try {
      await this.ensurePreviewWhileHoldingLock(payload, context, lock);
    } finally {
      await lock.release();
    }
  }

  private async ensurePreviewWhileHoldingLock(
    payload: PreviewEnsureJobPayload,
    context: JobHandlerContext,
    lock: PreviewJobLock
  ): Promise<void> {
    // Step 3: nothing to preview for a deleted or archived project.
    const project = await this.loadProjectOrStop(payload.projectId);
    if (!project) return;

    // Step 4: always show HEAD, so a late job never rolls the preview back.
    const targetRevisionId = this.chooseTargetRevisionId(payload, project);

    // Step 5: only React and Next.js projects have a preview template.
    const template = await this.findPreviewTemplateOrReportUnsupported(
      project,
      targetRevisionId,
      context
    );
    if (!template) return;

    const job = this.createEnsureJob({
      payload,
      context,
      lock,
      project,
      targetRevisionId,
      template,
    });

    // Step 6: reuse, resume or discard the sandbox the project already has.
    await this.sessions.reuseResumeOrDiscardActiveSession(job);

    // Step 7: no usable sandbox → create exactly one (after killing leftovers).
    if (!job.progress.sandboxId) {
      const isCreated = await this.sessions.createSandboxForProject(job);
      if (!isCreated) return;
    }

    // Step 8: warm mode only makes sure a sandbox exists.
    if (job.targetRevisionId === null) {
      logGenerationPipelineEvent('info', 'codegen.preview.ensure.warm_done', {
        jobId: job.context.jobId,
        projectId: project.id,
        sandboxId: job.progress.sandboxId,
      });
      return;
    }

    // Steps 9–12: bring the sandbox to the target revision and check the dev server.
    const targetFiles = await this.revisionSync.applyRevisionFilesToSandbox(
      job,
      job.targetRevisionId
    );
    await this.revisionSync.installDependenciesWhenPackageJsonChanged(job, targetFiles);
    await this.revisionSync.restartDevServerWhenNeeded(job);
    const verdict = await this.revisionSync.probeAndRestartOnceWhenUnhealthy(job);

    // Steps 13–14: tell everyone the result.
    if (verdict === 'healthy') {
      await this.results.reportHealthyPreview(job, job.targetRevisionId);
      return;
    }
    await this.results.reportUnhealthyPreviewAndMaybeRepair(job, job.targetRevisionId, verdict);
  }

  // Step 3
  private async loadProjectOrStop(projectId: string): Promise<ProjectRecord | null> {
    const project = await this.dependencies.turnRepository.findProjectById(projectId);
    if (!project || project.archivedAt) {
      logGenerationPipelineEvent('info', 'codegen.preview.ensure.project_missing', { projectId });
      return null;
    }
    return project;
  }

  // Step 4: null means warm mode (no files, just a sandbox).
  private chooseTargetRevisionId(
    payload: PreviewEnsureJobPayload,
    project: ProjectRecord
  ): string | null {
    if (payload.revisionId === null) return null;
    if (payload.revisionId !== project.headRevisionId) {
      logGenerationPipelineEvent('info', 'codegen.preview.ensure.converging_to_head', {
        projectId: project.id,
        jobRevisionId: payload.revisionId,
        headRevisionId: project.headRevisionId,
      });
    }
    return project.headRevisionId;
  }

  // Step 5
  private async findPreviewTemplateOrReportUnsupported(
    project: ProjectRecord,
    targetRevisionId: string | null,
    context: JobHandlerContext
  ): Promise<CodegenPreviewTemplate | null> {
    const template = getCodegenPreviewTemplate(project.techStack as TechStack);
    if (template) return template;

    await this.dependencies.publishProjectEventSafely({
      type: 'preview_failed',
      projectId: project.id,
      revisionId: targetRevisionId,
      message: PREVIEW_UNSUPPORTED_STACK_MESSAGE,
      willRepair: false,
      createdAt: this.dependencies.clock.now().toISOString(),
    });
    await this.dependencies.legacyMirror.mirrorSandboxStatus({
      projectId: project.id,
      workerName: context.workerName,
      status: 'unsupported',
      message: PREVIEW_UNSUPPORTED_STACK_MESSAGE,
      sandboxId: null,
      templateAlias: null,
      port: null,
    });
    return null;
  }

  private createEnsureJob(input: {
    payload: PreviewEnsureJobPayload;
    context: JobHandlerContext;
    lock: PreviewJobLock;
    project: ProjectRecord;
    targetRevisionId: string | null;
    template: CodegenPreviewTemplate;
  }): EnsureJob {
    const projectId = input.project.id;
    const devServer = this.dependencies.createDevServerController(async (log) => {
      await this.dependencies.publishProjectEventSafely({
        type: 'stage_log',
        projectId,
        turnId: null,
        stage: log.stage,
        level: log.level,
        message: log.message,
        createdAt: this.dependencies.clock.now().toISOString(),
      });
    });
    return {
      ...input,
      templateAlias: getSandboxTemplateAlias(input.template),
      devServer,
      progress: {
        session: null,
        sandboxId: null,
        leftoverSandboxIds: [],
        wasSandboxReused: false,
        wasSandboxJustStarted: false,
        didInstall: false,
        didRestartDevServer: false,
        installOutput: '',
        packageJsonSha256ToRecord: null,
        previewHost: null,
      },
    };
  }
}

export type { PreviewProcessorDependencies } from '@repo/shared-types/code-generation-worker/features/preview/jobs/ensure/preview-ensure-job-processor';
