/**
 * One `preview.ensure` job: make the project's single preview sandbox show the project's HEAD
 * revision. Reuses a running sandbox, resumes a paused one or creates a new one; writes only
 * changed files, installs only when package.json changed, restarts the dev server only when
 * needed, probes it, and reports the result (starting a repair turn when the preview is broken).
 */
import { getCodegenPreviewTemplate } from '@repo/config/codegen-templates';
import { logPlanProcess } from '@repo/config/plans';

import { RevisionNotFoundError } from '@repo/revisions';
import type {
  CodeGenerationSandboxStatus,
  CodegenJobPayload,
  PreviewEnsureJobPayload,
  PreviewProgressStatus,
  ProjectStreamEvent,
  TechStack,
} from '@repo/types';

import type { ServiceConfiguration } from '../../config/service-config';
import { isUnfixableBuildError } from '../codegen/errors';
import { getSandboxTemplateAlias } from '../codegen/starter-files';
import type { ProjectRecord, TurnRepository } from '../turns/turn-repository';
import type { DevServerController } from './dev-server-controller';

import type { LegacyCodegenPreviewMirror } from './legacy-codegen-preview-mirror';
import {
  PREVIEW_STDERR_TAIL_MAX_CHARACTERS,
  PREVIEW_UNSUPPORTED_STACK_MESSAGE,
} from './preview-constants';
import { calculatePackageJsonSha256, calculatePreviewFileChanges } from './preview-file-sync';
import { PreviewLockLostError } from './preview-errors';
import { PreviewJobLock } from './preview-job-lock';
import type { PreviewSessionRecord, PreviewSessionRepository } from './preview-session-repository';
import type { CodegenPreviewTemplate } from '@repo/types/config/constants/codegen';
import type {
  Clock,
  JobHandlerContext,
  JobQueueProducer,
  RedisLockProvider,
} from '@repo/types/pipeline-runtime/job-queue-types';
import type { RevisionFile, RevisionStore } from '@repo/types/revisions/revision-types';
import type {
  DevServerProbeVerdict,
  PublishPreviewStageLog,
} from '@repo/types/codeGeneration/features/preview/dev-server-controller';
import type { RepeatingTimer } from '@repo/types/codeGeneration/features/preview/job-keepalive-ticker';
import type { SandboxGateway } from '@repo/types/codeGeneration/features/preview/sandbox-gateway';

export type PreviewProcessorDependencies = {
  sessionRepository: PreviewSessionRepository;
  sandboxGateway: SandboxGateway;
  revisionStore: RevisionStore;
  turnRepository: TurnRepository;
  lockProvider: RedisLockProvider;
  codegenJobQueue: JobQueueProducer<CodegenJobPayload>;
  publishProjectEventSafely: (event: ProjectStreamEvent) => Promise<void>;
  legacyMirror: LegacyCodegenPreviewMirror;
  createDevServerController: (publishStageLog: PublishPreviewStageLog) => DevServerController;
  createRepeatingTimer: () => RepeatingTimer;
  clock: Clock;
  configuration: Pick<
    ServiceConfiguration,
    | 'previewLockTtlMs'
    | 'previewSandboxIdleTimeoutMs'
    | 'previewInstallTimeoutMs'
    | 'previewProbeTimeoutMs'
    | 'previewMaxRepairAttempts'
  >;
};

/** What the job knows so far. */
type EnsureJobProgress = {
  session: PreviewSessionRecord | null;
  sandboxId: string | null;
  /** Sandboxes of sessions this job closed; killed before a new sandbox is created. */
  leftoverSandboxIds: string[];
  /** True when the sandbox already showed a revision (reused or resumed), so only a diff is written. */
  wasSandboxReused: boolean;
  wasSandboxJustStarted: boolean;
  didInstall: boolean;
  /** True once this job restarted the dev server, so its stderr tail belongs to this job. */
  didRestartDevServer: boolean;
  installOutput: string;
  /** The package.json fingerprint the session may record once the preview is reported. */
  packageJsonSha256ToRecord: string | null;
  previewHost: string | null;
};

/** Everything one ensure job works with, passed from step to step. */
type EnsureJob = {
  payload: PreviewEnsureJobPayload;
  context: JobHandlerContext;
  lock: PreviewJobLock;
  project: ProjectRecord;
  targetRevisionId: string | null;
  template: CodegenPreviewTemplate;
  templateAlias: string;
  devServer: DevServerController;
  progress: EnsureJobProgress;
};

const STALE_SESSION_MESSAGE = 'The previous preview attempt did not finish.';
const NO_RESPONSE_MESSAGE = 'The preview server did not respond.';
const UP_WITH_ERRORS_MESSAGE =
  'Preview started with runtime errors; open it to see the in-app error overlay.';
const SESSION_ERROR_MAX_CHARACTERS = 2_000;

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class PreviewEnsureJobProcessor {
  constructor(private readonly dependencies: PreviewProcessorDependencies) {}

  async processEnsureJob(
    payload: PreviewEnsureJobPayload,
    context: JobHandlerContext
  ): Promise<void> {
    logPlanProcess('info', 'codegen.preview.ensure.start', {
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
    await this.reuseResumeOrDiscardActiveSession(job);

    // Step 7: no usable sandbox → create exactly one (after killing leftovers).
    if (!job.progress.sandboxId) {
      const isCreated = await this.createSandboxForProject(job);
      if (!isCreated) return;
    }

    // Step 8: warm mode only makes sure a sandbox exists.
    if (job.targetRevisionId === null) {
      logPlanProcess('info', 'codegen.preview.ensure.warm_done', {
        jobId: job.context.jobId,
        projectId: project.id,
        sandboxId: job.progress.sandboxId,
      });
      return;
    }

    // Steps 9–12: bring the sandbox to the target revision and check the dev server.
    const targetFiles = await this.applyRevisionFilesToSandbox(job, job.targetRevisionId);
    await this.installDependenciesWhenPackageJsonChanged(job, targetFiles);
    await this.restartDevServerWhenNeeded(job);
    const verdict = await this.probeAndRestartOnceWhenUnhealthy(job);

    // Steps 13–14: tell everyone the result.
    if (verdict === 'healthy') {
      await this.reportHealthyPreview(job, job.targetRevisionId);
      return;
    }
    await this.reportUnhealthyPreviewAndMaybeRepair(job, job.targetRevisionId, verdict);
  }

  // Step 3
  private async loadProjectOrStop(projectId: string): Promise<ProjectRecord | null> {
    const project = await this.dependencies.turnRepository.findProjectById(projectId);
    if (!project || project.archivedAt) {
      logPlanProcess('info', 'codegen.preview.ensure.project_missing', { projectId });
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
      logPlanProcess('info', 'codegen.preview.ensure.converging_to_head', {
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
      createdAt: this.nowIso(),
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
        createdAt: this.nowIso(),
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

  // Step 6
  private async reuseResumeOrDiscardActiveSession(job: EnsureJob): Promise<void> {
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
      await this.publishPreviewStatus(job, {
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
        logPlanProcess(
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
    logPlanProcess('info', 'codegen.preview.ensure.sandbox_missing', {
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

  // Step 7: returns false when E2B could not create the sandbox (already reported, no retry).
  private async createSandboxForProject(job: EnsureJob): Promise<boolean> {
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

    await this.publishPreviewStatus(job, {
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

    job.lock.throwIfLockWasLost();
    await this.dependencies.sessionRepository.setPreviewSessionSandboxId({
      sessionId: session.id,
      sandboxId,
      now: this.dependencies.clock.now(),
    });
    job.progress.sandboxId = sandboxId;
    job.progress.wasSandboxJustStarted = true;
    job.lock.keepSandboxAlive(sandboxId);
    logPlanProcess('info', 'codegen.preview.ensure.sandbox_created', {
      jobId: job.context.jobId,
      projectId: job.project.id,
      sessionId: session.id,
      sandboxId,
    });
    return true;
  }

  // At most one sandbox per project: kill what closed sessions left behind.
  private async killLeftoverSandboxes(job: EnsureJob): Promise<void> {
    for (const sandboxId of job.progress.leftoverSandboxIds) {
      const result = await this.dependencies.sandboxGateway.killSandbox(sandboxId);
      logPlanProcess('info', 'codegen.preview.ensure.leftover_killed', {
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
    logPlanProcess('error', 'codegen.preview.ensure.sandbox_create_failed', {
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
      createdAt: this.nowIso(),
    });
    await this.dependencies.legacyMirror.mirrorSandboxError({
      projectId: job.project.id,
      workerName: job.context.workerName,
      sandboxId: null,
      templateAlias: job.templateAlias,
      message,
    });
  }

  // Step 9: returns the target revision's files for the install step.
  private async applyRevisionFilesToSandbox(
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

    const changedFileCount = changes.filesToWrite.length + changes.pathsToDelete.length;
    if (changedFileCount > 0) {
      await this.publishPreviewStatus(job, {
        status: 'applying',
        legacyStatus: 'syncing',
        message: `Updating ${changedFileCount} files in the preview.`,
        sandboxId,
      });
      await this.dependencies.sandboxGateway.writeFiles(sandboxId, changes.filesToWrite);
      await this.dependencies.sandboxGateway.deleteFiles(sandboxId, changes.pathsToDelete);
    }
    logPlanProcess('info', 'codegen.preview.ensure.files_applied', {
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
      logPlanProcess('warn', 'codegen.preview.ensure.previous_revision_missing', {
        jobId: job.context.jobId,
        projectId: job.project.id,
        revisionId: shownRevisionId,
      });
      return null;
    }
  }

  // Step 10
  private async installDependenciesWhenPackageJsonChanged(
    job: EnsureJob,
    targetFiles: RevisionFile[]
  ): Promise<void> {
    const sandboxId = this.requireSandboxId(job);
    const previousSha256 = job.progress.session?.packageJsonSha256 ?? null;
    const targetSha256 = calculatePackageJsonSha256(targetFiles);
    if (targetSha256 !== null && targetSha256 === previousSha256) {
      job.progress.packageJsonSha256ToRecord = targetSha256;
      logPlanProcess('info', 'codegen.preview.ensure.install_skipped', {
        jobId: job.context.jobId,
        projectId: job.project.id,
      });
      return;
    }

    await this.publishPreviewStatus(job, {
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
    logPlanProcess('warn', 'codegen.preview.ensure.install_failed', {
      jobId: job.context.jobId,
      projectId: job.project.id,
      exitCode: result.exitCode,
    });
  }

  // Step 11: otherwise trust the dev server's hot reload after the file writes.
  private async restartDevServerWhenNeeded(job: EnsureJob): Promise<void> {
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
      job.progress.wasSandboxJustStarted || job.progress.didInstall || !wasPreviousProbeHealthy;
    if (!isRestartNeeded) return;
    await this.restartDevServer(job, previewHost);
  }

  private async restartDevServer(job: EnsureJob, previewHost: string): Promise<void> {
    const sandboxId = this.requireSandboxId(job);
    await this.publishPreviewStatus(job, {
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
  private async probeAndRestartOnceWhenUnhealthy(job: EnsureJob): Promise<DevServerProbeVerdict> {
    const verdict = await this.probe(job);
    if (verdict === 'healthy' || job.progress.didRestartDevServer) return verdict;
    logPlanProcess('info', 'codegen.preview.ensure.restart_after_unhealthy_probe', {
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
    logPlanProcess('info', 'codegen.preview.ensure.probe_result', {
      jobId: job.context.jobId,
      projectId: job.project.id,
      verdict,
    });
    return verdict;
  }

  // Step 13
  private async reportHealthyPreview(job: EnsureJob, targetRevisionId: string): Promise<void> {
    job.lock.throwIfLockWasLost();
    const previewUrl = await this.markSessionReady(job, targetRevisionId);
    await this.dependencies.sessionRepository.updateRevisionBuildStatus({
      revisionId: targetRevisionId,
      buildStatus: 'passing',
    });
    await this.publishPreviewReady(job, targetRevisionId, previewUrl);
  }

  // Step 14
  private async reportUnhealthyPreviewAndMaybeRepair(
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
    const willRepair = await this.tryStartRepairTurn(job, targetRevisionId, errorText);

    job.lock.throwIfLockWasLost();
    if (verdict === 'up') {
      // Reachable but erroring: keep the URL so the user sees the in-app error overlay.
      const previewUrl = await this.markSessionReady(job, targetRevisionId, UP_WITH_ERRORS_MESSAGE);
      await this.publishPreviewReady(job, targetRevisionId, previewUrl, UP_WITH_ERRORS_MESSAGE);
      await this.publishPreviewFailed(job, targetRevisionId, UP_WITH_ERRORS_MESSAGE, willRepair);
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
    await this.publishPreviewFailed(job, targetRevisionId, sessionError, willRepair);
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
      logPlanProcess('info', 'codegen.preview.ensure.failed_sandbox_killed', {
        jobId: job.context.jobId,
        projectId: job.project.id,
        sandboxId,
        result,
      });
    } catch (error) {
      // Best effort: the session is failed either way, and E2B pauses the sandbox when idle.
      logPlanProcess('warn', 'codegen.preview.ensure.failed_sandbox_kill_failed', {
        jobId: job.context.jobId,
        projectId: job.project.id,
        sandboxId,
        error: describeError(error),
      });
    }
  }

  // Step 15: true when a repair turn was created and its codegen job enqueued.
  private async tryStartRepairTurn(
    job: EnsureJob,
    targetRevisionId: string,
    errorText: string
  ): Promise<boolean> {
    const triggeredByTurnId = job.payload.triggeredByTurnId;
    const parent = triggeredByTurnId
      ? await this.dependencies.turnRepository.findTurnById(triggeredByTurnId)
      : null;
    if (!parent) return this.skipRepair(job, 'no_trigger');
    // HEAD came from another turn (a late job converged to it); that turn's own ensure repairs it.
    if (parent.resultRevisionId !== null && parent.resultRevisionId !== targetRevisionId) {
      return this.skipRepair(job, 'stale_trigger');
    }
    if (isUnfixableBuildError(errorText)) return this.skipRepair(job, 'unfixable');

    const parentAttempt = parent.kind === 'repair' ? parent.repairAttempt : 0;
    const repairAttempt = parentAttempt + 1;
    if (repairAttempt > this.dependencies.configuration.previewMaxRepairAttempts) {
      return this.skipRepair(job, 'limit');
    }

    const repairTurn = await this.dependencies.turnRepository.createRepairTurn({
      projectId: job.project.id,
      threadId: parent.threadId,
      userId: job.payload.userId,
      parentTurnId: parent.id,
      baseRevisionId: targetRevisionId,
      repairAttempt,
      errorText,
    });
    if (!repairTurn) return this.skipRepair(job, 'turn_active');

    try {
      await this.dependencies.codegenJobQueue.enqueueJob({
        jobId: repairTurn.jobId,
        payload: {
          kind: 'codegen.repair',
          projectId: job.project.id,
          threadId: parent.threadId,
          turnId: repairTurn.id,
          parentTurnId: parent.id,
          userId: job.payload.userId,
          baseRevisionId: targetRevisionId,
          repairAttempt,
          errorText,
          techStack: job.project.techStack as TechStack,
        },
      });
    } catch (error) {
      // The queued repair turn is failed later by the stale-turn reaper (spec 16).
      logPlanProcess('error', 'codegen.preview.ensure.repair_enqueue_failed', {
        jobId: job.context.jobId,
        projectId: job.project.id,
        repairTurnId: repairTurn.id,
        error: describeError(error),
      });
      return false;
    }
    logPlanProcess('info', 'codegen.preview.ensure.repair_enqueued', {
      jobId: job.context.jobId,
      projectId: job.project.id,
      repairTurnId: repairTurn.id,
      repairAttempt,
    });
    return true;
  }

  private skipRepair(
    job: EnsureJob,
    reason: 'limit' | 'unfixable' | 'no_trigger' | 'stale_trigger' | 'turn_active'
  ): false {
    logPlanProcess('info', 'codegen.preview.ensure.repair_skipped', {
      jobId: job.context.jobId,
      projectId: job.project.id,
      reason,
    });
    return false;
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

  private async publishPreviewReady(
    job: EnsureJob,
    targetRevisionId: string,
    previewUrl: string,
    legacyNote?: string
  ): Promise<void> {
    const sandboxId = this.requireSandboxId(job);
    await this.dependencies.publishProjectEventSafely({
      type: 'preview_ready',
      projectId: job.project.id,
      revisionId: targetRevisionId,
      sandboxId,
      previewUrl,
      createdAt: this.nowIso(),
    });
    await this.dependencies.legacyMirror.mirrorSandboxReady({
      projectId: job.project.id,
      workerName: job.context.workerName,
      sandboxId,
      templateAlias: job.templateAlias,
      previewUrl,
      port: job.template.port,
      note: legacyNote,
    });
  }

  private async publishPreviewFailed(
    job: EnsureJob,
    targetRevisionId: string,
    message: string,
    willRepair: boolean
  ): Promise<void> {
    await this.dependencies.publishProjectEventSafely({
      type: 'preview_failed',
      projectId: job.project.id,
      revisionId: targetRevisionId,
      message,
      willRepair,
      createdAt: this.nowIso(),
    });
  }

  private async publishPreviewStatus(
    job: EnsureJob,
    input: {
      status: PreviewProgressStatus;
      legacyStatus: CodeGenerationSandboxStatus;
      message: string;
      sandboxId: string | null;
    }
  ): Promise<void> {
    await this.dependencies.publishProjectEventSafely({
      type: 'preview_status',
      projectId: job.project.id,
      revisionId: job.targetRevisionId,
      status: input.status,
      message: input.message,
      createdAt: this.nowIso(),
    });
    await this.dependencies.legacyMirror.mirrorSandboxStatus({
      projectId: job.project.id,
      workerName: job.context.workerName,
      status: input.legacyStatus,
      message: input.message,
      sandboxId: input.sandboxId,
      templateAlias: job.templateAlias,
      port: null,
    });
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

  private requireSession(job: EnsureJob): PreviewSessionRecord {
    if (!job.progress.session) {
      throw new Error(`The preview job for project ${job.project.id} has no preview session.`);
    }
    return job.progress.session;
  }

  private nowIso(): string {
    return this.dependencies.clock.now().toISOString();
  }
}
