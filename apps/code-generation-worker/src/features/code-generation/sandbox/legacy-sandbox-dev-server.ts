import {
  buildRepairErrorChars,
  sandboxRequestTimeoutMs,
  sandboxStartTimeoutMs,
  startStderrPublishCap,
} from '@repo/utils/config/code-generation';

import { publishStageLog } from '../legacy/events';

import type {
  CodeGenerationSandboxStatus,
  CodeGenerationWorkerJob,
} from '@repo/service-integrations/plans';
import type { CodegenPreviewTemplate } from '@repo/shared-types/service-integrations/constants/codegen';
import type { Sandbox } from 'e2b';
export class LegacySandboxDevServer {
  private startStderr = '';
  get stderr() {
    return this.startStderr;
  }
  constructor(
    private readonly job: CodeGenerationWorkerJob,
    private readonly template: CodegenPreviewTemplate,
    private readonly markStatus: (
      status: CodeGenerationSandboxStatus,
      message: string
    ) => Promise<void>
  ) {}

  /** Kill any running dev server, then (re)start it in the background. */
  async restartDevServer(
    sandbox: Sandbox,
    envs: Record<string, string> | undefined,
    attempt: number
  ) {
    await sandbox.commands
      .run('pkill -f vite || true; pkill -f "next dev" || true; pkill -f next-server || true', {
        cwd: this.template.appDir,
        requestTimeoutMs: sandboxRequestTimeoutMs,
        timeoutMs: 30_000,
      })
      .catch(() => {});

    this.startStderr = '';
    let stderrEvents = 0;
    await this.markStatus(
      'starting',
      attempt === 0
        ? 'Starting generated app preview in E2B.'
        : `Restarting preview after repair (attempt ${attempt}).`
    );
    // Long-running dev server: disable the command timeout (a finite timeoutMs
    // rejects later, off the await, as an unhandled rejection that crashes the
    // worker). Don't await completion; swallow any late error. A misbehaving app
    // can panic on every request, so cap how many stderr lines we republish
    // while still accumulating the full tail for the repair re-prompt.
    void sandbox.commands
      .run(this.template.startCommand, {
        background: true,
        cwd: this.template.appDir,
        envs,
        requestTimeoutMs: sandboxRequestTimeoutMs,
        timeoutMs: 0,
        onStdout: async (data) => {
          await publishStageLog(this.job, {
            stage: 'sandbox.starting.stdout',
            level: 'debug',
            message: data.slice(-1_000),
          });
        },
        onStderr: async (data) => {
          this.startStderr = (this.startStderr + data).slice(-buildRepairErrorChars);
          stderrEvents += 1;
          if (stderrEvents <= startStderrPublishCap) {
            await publishStageLog(this.job, {
              stage: 'sandbox.starting.stderr',
              level: 'warn',
              message: data.slice(-1_000),
            });
          }
        },
      })
      .catch(() => {});
  }

  /**
   * Probe the dev server: `healthy` = responds 2xx/3xx, `up` = responds but
   * errors (e.g. 500), `down` = no response within the window.
   */
  async probeDevServer(sandbox: Sandbox): Promise<'healthy' | 'up' | 'down'> {
    const port = this.template.port;
    const script = `verdict=DOWN; for i in $(seq 1 60); do code=$(curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:${port} 2>/dev/null || echo 000); if [ "$code" != "000" ]; then verdict=UP; fi; case "$code" in 2*|3*) echo HEALTHY; exit 0;; esac; sleep 2; done; echo "$verdict"; exit 0`;
    const result = await sandbox.commands.run(script, {
      cwd: this.template.appDir,
      requestTimeoutMs: sandboxRequestTimeoutMs,
      timeoutMs: sandboxStartTimeoutMs,
    });
    const out = (result.stdout ?? '').trim();
    return out.includes('HEALTHY') ? 'healthy' : out.includes('UP') ? 'up' : 'down';
  }
}
