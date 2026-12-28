import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import {
  PREVIEW_DEV_SERVER_KILL_COMMAND,
  PREVIEW_STDERR_STAGE_LOG_LIMIT,
  PREVIEW_STDERR_TAIL_MAX_CHARACTERS,
} from '@repo/utils/constants/generation/preview';
import {
  APP_CHECK_INCONCLUSIVE_EXIT_CODES,
  APP_CHECK_TIMEOUT_MS,
  KILL_COMMAND_TIMEOUT_MS,
  STDERR_STAGE_LOG_MAX_CHARACTERS,
  PROBE_REQUEST_MAX_SECONDS,
  PROBE_SLEEP_SECONDS,
  PROBE_DEADLINE_MARGIN_SECONDS,
} from '@repo/utils/constants/services/code-generation-worker';

import type {
  DevServerControllerContract,
  DevServerProbeVerdict,
  PublishPreviewStageLog,
} from '@repo/shared-types/code-generation-worker/features/preview/sandbox/dev-server-controller';
import type { SandboxGateway } from '@repo/shared-types/code-generation-worker/features/preview/sandbox-gateway';
import type { CodegenPreviewTemplate } from '@repo/shared-types/service-integrations/constants/codegen';

/**
 * Starts, restarts and probes the dev server inside a preview sandbox. Keeps the last part of
 * its stderr for the error text of a failed preview and publishes a capped number of stderr lines.
 */

/** Room between the polling deadline and the command timeout: one last request + sleep, plus slack. */

/**
 * Polls the dev server until a deadline that ends before `timeoutMs`, so the verdict is always
 * printed before E2B aborts the command: HEALTHY = 2xx/3xx, UP = answers with an error, DOWN =
 * no answer. A refused connection makes curl print `000` and fail, which is not an answer.
 */
function buildProbeScript(port: number, timeoutMs: number): string {
  const pollSeconds = Math.max(1, Math.floor(timeoutMs / 1_000) - PROBE_DEADLINE_MARGIN_SECONDS);
  return `deadline=$(( $(date +%s) + ${pollSeconds} )); verdict=DOWN; while :; do code=$(curl -s -o /dev/null -m ${PROBE_REQUEST_MAX_SECONDS} -w "%{http_code}" http://127.0.0.1:${port} 2>/dev/null); case "$code" in 2*|3*) echo HEALTHY; exit 0;; ""|000*) ;; *) verdict=UP;; esac; if [ "$(date +%s)" -ge "$deadline" ]; then break; fi; sleep ${PROBE_SLEEP_SECONDS}; done; echo "$verdict"; exit 0`;
}

export class DevServerController implements DevServerControllerContract {
  private readonly sandboxGateway: SandboxGateway;
  private readonly publishStageLog: PublishPreviewStageLog;
  private stderrTail = '';
  private stderrEventsPublished = 0;
  /** Bumped on each restart so a killed server's late stderr is ignored. */
  private restartNumber = 0;

  constructor(dependencies: {
    sandboxGateway: SandboxGateway;
    publishStageLog: PublishPreviewStageLog;
  }) {
    this.sandboxGateway = dependencies.sandboxGateway;
    this.publishStageLog = dependencies.publishStageLog;
  }

  async restartDevServer(input: {
    sandboxId: string;
    template: CodegenPreviewTemplate;
    previewHost: string;
  }): Promise<void> {
    // Step 1: stop any dev server that is still running; its exit code does not matter.
    await this.killRunningDevServer(input.sandboxId, input.template);

    // Step 2: a new server starts with an empty stderr tail and a fresh stage-log budget.
    this.stderrTail = '';
    this.stderrEventsPublished = 0;
    this.restartNumber += 1;
    const restartNumber = this.restartNumber;

    // Step 3: start the server in the background; Vite must be told the public preview host.
    let envs: Record<string, string> | undefined;
    if (input.template.kind === 'vite') {
      envs = { __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS: input.previewHost };
    }
    await this.sandboxGateway.startBackgroundCommand(input.sandboxId, {
      command: input.template.startCommand,
      cwd: input.template.appDir,
      envs,
      onStderr: (text) => {
        if (restartNumber === this.restartNumber) this.recordStderr(text);
      },
    });
  }

  async probeDevServer(input: {
    sandboxId: string;
    template: CodegenPreviewTemplate;
    timeoutMs: number;
  }): Promise<DevServerProbeVerdict> {
    try {
      const result = await this.sandboxGateway.runCommand(input.sandboxId, {
        command: buildProbeScript(input.template.port, input.timeoutMs),
        cwd: input.template.appDir,
        timeoutMs: input.timeoutMs,
      });
      const output = result.stdout.trim();
      if (output.includes('HEALTHY')) {
        return (await this.isAppBroken(input.sandboxId, input.template)) ? 'up' : 'healthy';
      }
      if (output.includes('UP')) return 'up';
      return 'down';
    } catch (error) {
      // The probe itself timed out before printing DOWN: the server never answered.
      logGenerationPipelineEvent('warn', 'codegen.preview.dev_server.probe_failed', {
        sandboxId: input.sandboxId,
        error: error instanceof Error ? error.message : String(error),
      });
      return 'down';
    }
  }

  /** True when the server answers but the app behind it does not build; keeps the error for the repair. */
  private async isAppBroken(sandboxId: string, template: CodegenPreviewTemplate): Promise<boolean> {
    if (template.checkCommand === null) return false;
    const result = await this.sandboxGateway.runCommand(sandboxId, {
      command: template.checkCommand,
      cwd: template.appDir,
      timeoutMs: APP_CHECK_TIMEOUT_MS,
    });
    if (result.exitCode === 0) return false;
    logGenerationPipelineEvent('warn', 'codegen.preview.dev_server.app_check_failed', {
      sandboxId,
      exitCode: result.exitCode,
    });
    if (APP_CHECK_INCONCLUSIVE_EXIT_CODES.includes(result.exitCode)) return false;
    this.stderrTail = `${this.stderrTail}\n${result.stdout}${result.stderr}`.slice(
      -PREVIEW_STDERR_TAIL_MAX_CHARACTERS
    );
    return true;
  }

  readStderrTail(): string {
    return this.stderrTail;
  }

  private async killRunningDevServer(
    sandboxId: string,
    template: CodegenPreviewTemplate
  ): Promise<void> {
    try {
      await this.sandboxGateway.runCommand(sandboxId, {
        command: PREVIEW_DEV_SERVER_KILL_COMMAND,
        cwd: template.appDir,
        timeoutMs: KILL_COMMAND_TIMEOUT_MS,
      });
    } catch (error) {
      // Nothing to kill is fine; if the sandbox is really gone, starting the server fails loudly.
      logGenerationPipelineEvent('warn', 'codegen.preview.dev_server.kill_failed', {
        sandboxId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private recordStderr(text: string): void {
    this.stderrTail = (this.stderrTail + text).slice(-PREVIEW_STDERR_TAIL_MAX_CHARACTERS);
    if (this.stderrEventsPublished >= PREVIEW_STDERR_STAGE_LOG_LIMIT) return;
    this.stderrEventsPublished += 1;
    void this.publishStderrLine(text);
  }

  private async publishStderrLine(text: string): Promise<void> {
    try {
      await this.publishStageLog({
        level: 'warn',
        stage: 'preview.dev_server.stderr',
        message: text.slice(-STDERR_STAGE_LOG_MAX_CHARACTERS),
      });
    } catch (error) {
      // A lost stderr line is only a progress message; the tail above still has the text.
      logGenerationPipelineEvent('warn', 'codegen.preview.dev_server.stderr_publish_failed', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
