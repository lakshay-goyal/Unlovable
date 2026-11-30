/**
 * SandboxPreviewRunner — owns the E2B sandbox lifecycle for one preview.
 *
 * It creates the sandbox, syncs starter + generated files (incrementally during
 * the stream, fully before build), then runs install → build → start with a
 * self-repair loop: the dev server serves from source, so a failed production
 * build is non-fatal, but a code error (failed build or a server that errors on
 * every request) is fed back to codegen to patch the files and retried up to a
 * cap. It also publishes every status transition over Redis.
 */

/**
 * SandboxPreviewRunner — owns the E2B sandbox lifecycle for one preview.
 *
 * It creates the sandbox, syncs starter + generated files (incrementally during
 * the stream, fully before build), then runs install → build → start with a
 * self-repair loop: the dev server serves from source, so a failed production
 * build is non-fatal, but a code error (failed build or a server that errors on
 * every request) is fed back to codegen to patch the files and retried up to a
 * cap. It also publishes every status transition over Redis.
 */
/**
 * SandboxPreviewRunner — owns the E2B sandbox lifecycle for one preview.
 *
 * It creates the sandbox, syncs starter + generated files (incrementally during
 * the stream, fully before build), then runs install → build → start with a
 * self-repair loop: the dev server serves from source, so a failed production
 * build is non-fatal, but a code error (failed build or a server that errors on
 * every request) is fed back to codegen to patch the files and retried up to a
 * cap. It also publishes every status transition over Redis.
 */
/**
 * SandboxPreviewRunner — owns the E2B sandbox lifecycle for one preview.
 *
 * It creates the sandbox, syncs starter + generated files (incrementally during
 * the stream, fully before build), then runs install → build → start with a
 * self-repair loop: the dev server serves from source, so a failed production
 * build is non-fatal, but a code error (failed build or a server that errors on
 * every request) is fed back to codegen to patch the files and retried up to a
 * cap. It also publishes every status transition over Redis.
 */
import { Sandbox } from 'e2b';

import {
  buildRepairErrorChars,
  sandboxBuildRepairAttempts,
  sandboxBuildTimeoutMs,
  sandboxIncrementalSyncIntervalMs,
  sandboxInitialTimeoutMs,
  sandboxInstallTimeoutMs,
  sandboxKeepAliveIntervalMs,
  sandboxRequestTimeoutMs,
} from '@repo/utils/config/code-generation';

import { parseCompletedActions } from '../artifacts/artifact-parser';
import { publishSafely, publishStageLog } from '../legacy/events';
import { updateSandboxState } from '../legacy/repository';

import { buildErrorText, isUnfixableBuildError } from './errors';
import { LegacySandboxDevServer } from './legacy-sandbox-dev-server';
import { SandboxBuildRepair } from './sandbox-build-repair';
import {
  getSandboxTemplateAlias,
  getStarterFiles,
  isStarterInfrastructureFile,
  mergePackageJsonDependencies,
  sanitizeGeneratedFilePath,
} from './starter-files';

import type {
  CodeGenerationSandboxStatus,
  CodeGenerationWorkerJob,
  GeneratedCodeFile,
} from '@repo/service-integrations/plans';
import type { CodegenPreviewTemplate } from '@repo/shared-types/service-integrations/constants/codegen';

export class SandboxPreviewRunner {
  private readonly repair: SandboxBuildRepair;
  private readonly devServer: LegacySandboxDevServer;
  private sandbox: Sandbox | null = null;
  private readonly writtenFiles = new Map<string, string>();
  private hasSyncedStarter = false;
  private pendingXml: string | null = null;
  private lastIncrementalSyncAt = 0;
  /** Last non-fatal production build error, surfaced after a successful preview. */
  private lastBuildError: string | null = null;
  readonly templateAlias: string;

  constructor(
    private readonly job: CodeGenerationWorkerJob,
    private readonly template: CodegenPreviewTemplate
  ) {
    this.templateAlias = getSandboxTemplateAlias(template);
    this.repair = new SandboxBuildRepair(job, this.writtenFiles, (files, source) =>
      this.syncFiles(files, source)
    );
    this.devServer = new LegacySandboxDevServer(job, template, (status, message) =>
      this.markStatus(status, message)
    );
  }

  get sandboxId() {
    return this.sandbox?.sandboxId;
  }

  async markStatus(
    status: CodeGenerationSandboxStatus,
    message: string,
    input: {
      previewUrl?: string;
      errorMessage?: string;
      readyAt?: Date;
    } = {}
  ) {
    await updateSandboxState(this.job, {
      status,
      sandboxId: this.sandbox?.sandboxId ?? null,
      template: this.templateAlias,
      port: this.template.port,
      previewUrl: 'previewUrl' in input ? (input.previewUrl ?? null) : undefined,
      errorMessage: 'errorMessage' in input ? (input.errorMessage ?? null) : undefined,
      startedAt: status === 'creating' ? new Date() : undefined,
      readyAt: 'readyAt' in input ? (input.readyAt ?? null) : undefined,
    });

    await publishSafely({
      type: 'sandbox_status',
      jobId: this.job.jobId,
      codeGenerationId: this.job.codeGenerationId,
      planId: this.job.planId,
      workerId: this.job.workerId,
      status,
      sandboxId: this.sandbox?.sandboxId,
      template: this.templateAlias,
      previewUrl: input.previewUrl,
      port: this.template.port,
      message,
      createdAt: new Date().toISOString(),
    });
  }

  async create() {
    await this.markStatus('creating', 'Creating E2B preview sandbox.');
    this.sandbox = await Sandbox.create(this.templateAlias, {
      metadata: {
        app: 'unlovable',
        jobId: this.job.jobId,
        codeGenerationId: this.job.codeGenerationId,
        planId: this.job.planId,
        template: this.templateAlias,
      },
      secure: false,
      requestTimeoutMs: sandboxRequestTimeoutMs,
      timeoutMs: sandboxInitialTimeoutMs,
    });
    await this.markStatus('syncing', 'E2B sandbox created; syncing starter files.');
    await this.syncStarterFiles();

    if (this.pendingXml) {
      const pendingXml = this.pendingXml;
      this.pendingXml = null;
      await this.syncXml(pendingXml);
    }
  }

  private async syncStarterFiles() {
    if (!this.sandbox || this.hasSyncedStarter) {
      return;
    }

    const starterFiles = await getStarterFiles(this.template);
    this.hasSyncedStarter = true;

    if (!starterFiles.length) {
      await publishStageLog(this.job, {
        stage: 'sandbox.starter_sync.skipped',
        level: 'warn',
        message: 'Starter files were not found locally; relying on the E2B template contents.',
        metadata: {
          starter: this.template.starterName,
          template: this.templateAlias,
        },
      });
      return;
    }

    await this.syncFiles(starterFiles, 'starter');
    await publishStageLog(this.job, {
      stage: 'sandbox.starter_sync.completed',
      message: 'Synced local starter files into the E2B sandbox.',
      metadata: {
        files: starterFiles.length,
        starter: this.template.starterName,
        template: this.templateAlias,
      },
    });
  }

  private async restoreStarterInfrastructure() {
    if (!this.sandbox) {
      return;
    }

    const infrastructureFiles = (await getStarterFiles(this.template)).filter(
      isStarterInfrastructureFile
    );

    if (!infrastructureFiles.length) {
      return;
    }

    await this.syncFiles(infrastructureFiles, 'starter');
    await publishStageLog(this.job, {
      stage: 'sandbox.starter_infrastructure_restored',
      message: 'Restored starter shadcn infrastructure before building.',
      metadata: {
        files: infrastructureFiles.length,
        starter: this.template.starterName,
      },
    });
  }

  private async prepareGeneratedFilesForBuild(files: GeneratedCodeFile[]) {
    const starterPackage = (await getStarterFiles(this.template)).find(
      (file) => file.path === 'package.json'
    );

    if (!starterPackage) {
      return files;
    }

    return files.map((file) =>
      file.path === 'package.json' ? mergePackageJsonDependencies(file, starterPackage) : file
    );
  }

  async syncFiles(files: GeneratedCodeFile[], source: 'starter' | 'incremental' | 'final') {
    if (!this.sandbox || files.length === 0) {
      return;
    }

    const entries = files
      .map((file) => {
        const safePath = sanitizeGeneratedFilePath(file.path);

        if (!safePath) {
          return null;
        }

        if (source !== 'final' && this.writtenFiles.get(safePath) === file.content) {
          return null;
        }

        this.writtenFiles.set(safePath, file.content);

        return {
          path: `${this.template.appDir}/${safePath}`,
          data: file.content,
        };
      })
      .filter((entry): entry is { path: string; data: string } => Boolean(entry));

    if (!entries.length) {
      return;
    }

    await this.sandbox.files.writeFiles(entries, {
      requestTimeoutMs: sandboxRequestTimeoutMs,
    });
    await this.markStatus(
      'syncing',
      `${source === 'final' ? 'Final' : source === 'starter' ? 'Starter' : 'Incremental'} E2B file sync wrote ${entries.length} file${entries.length === 1 ? '' : 's'}.`
    );
  }

  async syncXml(xml: string) {
    if (!this.sandbox) {
      this.pendingXml = xml;
      return;
    }

    // Throttle incremental syncs so per-chunk reparses and sandbox writes do
    // not slow the LLM stream; the final sync in buildAndStart writes the
    // complete artifact regardless.
    const now = Date.now();

    if (now - this.lastIncrementalSyncAt < sandboxIncrementalSyncIntervalMs) {
      return;
    }

    this.lastIncrementalSyncAt = now;
    const { files } = parseCompletedActions(xml);
    await this.syncFiles(files, 'incremental');
  }

  private async runCommand(
    status: Extract<CodeGenerationSandboxStatus, 'installing' | 'building' | 'starting'>,
    command: string,
    message: string,
    timeoutMs: number
  ) {
    if (!this.sandbox) {
      throw new Error('Sandbox has not been created.');
    }

    await this.markStatus(status, message);
    await publishStageLog(this.job, {
      stage: `sandbox.${status}.start`,
      message,
      metadata: {
        command,
        template: this.templateAlias,
      },
    });

    return this.sandbox.commands.run(command, {
      cwd: this.template.appDir,
      requestTimeoutMs: sandboxRequestTimeoutMs,
      timeoutMs,
      onStdout: async (data) => {
        await publishStageLog(this.job, {
          stage: `sandbox.${status}.stdout`,
          level: 'debug',
          message: data.slice(-1_000),
        });
      },
      onStderr: async (data) => {
        await publishStageLog(this.job, {
          stage: `sandbox.${status}.stderr`,
          level: 'warn',
          message: data.slice(-1_000),
        });
      },
    });
  }

  async buildAndStart(files: GeneratedCodeFile[]) {
    if (!this.sandbox) {
      await this.create();
    }

    if (!this.sandbox) {
      throw new Error('Unable to create E2B sandbox.');
    }

    const sandbox = this.sandbox;

    // The sandbox timeout is normally refreshed by client heartbeats from the
    // playground. During a server-side build no client is attached, so without a
    // server-side keepalive the sandbox is reaped mid-build and every following
    // call fails with "Sandbox not found". Re-assert the timeout on an interval
    // for the whole install→build→start sequence.
    const refreshSandboxTimeout = async () => {
      try {
        await sandbox.setTimeout(sandboxInitialTimeoutMs, { requestTimeoutMs: 30_000 });
      } catch (error) {
        await publishStageLog(this.job, {
          stage: 'sandbox.keepalive.failed',
          level: 'warn',
          message: error instanceof Error ? error.message : 'Unable to refresh sandbox timeout.',
        });
      }
    };

    await refreshSandboxTimeout();
    const keepAlive = setInterval(() => {
      void refreshSandboxTimeout();
    }, sandboxKeepAliveIntervalMs);

    try {
      await this.syncStarterFiles();
      const buildFiles = await this.prepareGeneratedFilesForBuild(files);
      await this.syncFiles(buildFiles, 'final');
      await this.restoreStarterInfrastructure();
      await this.runCommand(
        'installing',
        this.template.installCommand,
        'Installing generated app dependencies in E2B.',
        sandboxInstallTimeoutMs
      );

      const previewHost = sandbox.getHost(this.template.port);
      const commandEnvs =
        this.template.kind === 'vite'
          ? { __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS: previewHost }
          : undefined;

      // Build + start with a self-repair loop. The dev server serves directly
      // from source, so a failed production build (often an OOM on heavy apps)
      // is non-fatal. A *code* error — a failed build or a dev server that boots
      // but errors on every request — is fed back to codegen to patch the files,
      // then rebuilt/restarted, up to a cap. When the server is reachable but
      // still erroring after repairs, the URL is emitted anyway so the preview
      // (with its in-app error overlay) is viewable.
      for (let attempt = 0; attempt <= sandboxBuildRepairAttempts; attempt += 1) {
        this.lastBuildError = null;
        try {
          await this.runCommand(
            'building',
            this.template.buildCommand,
            attempt === 0
              ? 'Building generated app in E2B.'
              : `Rebuilding generated app after repair (attempt ${attempt}).`,
            sandboxBuildTimeoutMs
          );
        } catch (error) {
          this.lastBuildError = buildErrorText(error);
          await publishStageLog(this.job, {
            stage: 'sandbox.building.skipped',
            level: 'warn',
            message: `Production build failed; continuing with dev server. ${this.lastBuildError}`,
          });
        }

        await this.devServer.restartDevServer(sandbox, commandEnvs, attempt);
        const verdict = await this.devServer.probeDevServer(sandbox);

        if (verdict === 'healthy') {
          await this.emitReady(sandbox, previewHost);
          return;
        }

        const errorText = [this.devServer.stderr, this.lastBuildError]
          .filter(Boolean)
          .join('\n')
          .slice(-buildRepairErrorChars);
        const codeFixable = errorText.length > 0 && !isUnfixableBuildError(errorText);

        if (attempt < sandboxBuildRepairAttempts && codeFixable) {
          const repaired = await this.repair.repairBuildErrors(
            errorText || 'The generated app failed to start.'
          );
          if (repaired) {
            continue;
          }
        }

        // No further repair: emit the URL if the server is at least reachable
        // (so the running app + its error overlay are viewable); otherwise fail.
        if (verdict === 'up') {
          await this.emitReady(
            sandbox,
            previewHost,
            'Preview started with runtime errors; open it to see the in-app error overlay.'
          );
          return;
        }

        throw new Error(
          `Preview failed to start. ${errorText || 'Dev server did not respond.'}`.slice(0, 2_000)
        );
      }
    } finally {
      clearInterval(keepAlive);
    }
  }

  /** Mark the sandbox ready and publish the preview URL. */
  private async emitReady(sandbox: Sandbox, previewHost: string, note?: string) {
    const previewUrl = `https://${previewHost}`;
    const readyAt = new Date();
    await this.markStatus('ready', note ?? 'Generated app preview is ready.', {
      previewUrl,
      readyAt,
    });
    await publishSafely({
      type: 'sandbox_ready',
      jobId: this.job.jobId,
      codeGenerationId: this.job.codeGenerationId,
      planId: this.job.planId,
      workerId: this.job.workerId,
      sandboxId: sandbox.sandboxId,
      template: this.templateAlias,
      previewUrl,
      port: this.template.port,
      createdAt: readyAt.toISOString(),
    });
  }

  async fail(message: string) {
    await this.markStatus('failed', message, {
      errorMessage: message,
    });
    await publishSafely({
      type: 'sandbox_error',
      jobId: this.job.jobId,
      codeGenerationId: this.job.codeGenerationId,
      planId: this.job.planId,
      workerId: this.job.workerId,
      sandboxId: this.sandbox?.sandboxId,
      template: this.templateAlias,
      message,
      createdAt: new Date().toISOString(),
    });
  }
}
