/**
 * The only place the Preview Manager talks to the E2B SDK. Maps SDK calls onto the
 * `SandboxGateway` contract: "sandbox not found" becomes `'missing'`, a failing command becomes
 * a result with a non-zero exit code, and background commands never reject later.
 */
/**
 * The only place the Preview Manager talks to the E2B SDK. Maps SDK calls onto the
 * `SandboxGateway` contract: "sandbox not found" becomes `'missing'`, a failing command becomes
 * a result with a non-zero exit code, and background commands never reject later.
 */
import { CommandExitError, NotFoundError, Sandbox } from 'e2b';

import { serviceConfiguration } from '@repo/utils/config/code-generation-service';
import {
  COMMAND_ABORTED_EXIT_CODE,
  E2B_REQUEST_TIMEOUT_MS,
} from '@repo/utils/constants/services/code-generation-worker';

import type { SandboxSdk } from '@repo/shared-types/code-generation-worker/features/preview/sandbox/e2b-sandbox-gateway';
import type {
  SandboxCommandResult,
  SandboxGateway,
  SandboxRuntimeState,
} from '@repo/shared-types/code-generation-worker/features/preview/sandbox-gateway';

/** Same default as `features/codegen/config.ts` `sandboxRequestTimeoutMs`. */

/** Exit code reported when the SDK aborts a command without one (timeout, lost connection). */

/** `SandboxNotFoundError` (and file-not-found) both extend `NotFoundError`. */
function isNotFoundError(error: unknown): boolean {
  return error instanceof NotFoundError;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class E2bSandboxGateway implements SandboxGateway {
  private readonly sandboxSdk: SandboxSdk;
  private readonly secure: boolean;
  private readonly requestTimeoutMs: number;
  private readonly connectedSandboxes = new Map<string, Sandbox>();

  constructor(options: { sandboxSdk?: SandboxSdk; secure: boolean; requestTimeoutMs?: number }) {
    this.sandboxSdk = options.sandboxSdk ?? Sandbox;
    this.secure = options.secure;
    this.requestTimeoutMs = options.requestTimeoutMs ?? E2B_REQUEST_TIMEOUT_MS;
  }

  async createSandbox(input: {
    templateAlias: string;
    metadata: Record<string, string>;
    timeoutMs: number;
  }): Promise<{ sandboxId: string }> {
    // `onTimeout: 'pause'` keeps the warm sandbox when nobody extends it; `connect` resumes it.
    const sandbox = await this.sandboxSdk.create(input.templateAlias, {
      metadata: input.metadata,
      timeoutMs: input.timeoutMs,
      secure: this.secure,
      lifecycle: { onTimeout: 'pause' },
      requestTimeoutMs: this.requestTimeoutMs,
    });
    this.connectedSandboxes.set(sandbox.sandboxId, sandbox);
    return { sandboxId: sandbox.sandboxId };
  }

  async getSandboxState(sandboxId: string): Promise<SandboxRuntimeState> {
    try {
      const info = await this.sandboxSdk.getInfo(sandboxId, {
        requestTimeoutMs: this.requestTimeoutMs,
      });
      return info.state;
    } catch (error) {
      if (!isNotFoundError(error)) throw error;
      this.connectedSandboxes.delete(sandboxId);
      return 'missing';
    }
  }

  async connectToSandbox(sandboxId: string): Promise<'connected' | 'missing'> {
    try {
      const sandbox = await this.sandboxSdk.connect(sandboxId, {
        requestTimeoutMs: this.requestTimeoutMs,
      });
      this.connectedSandboxes.set(sandboxId, sandbox);
      return 'connected';
    } catch (error) {
      if (!isNotFoundError(error)) throw error;
      this.connectedSandboxes.delete(sandboxId);
      return 'missing';
    }
  }

  async extendSandboxTimeout(
    sandboxId: string,
    timeoutMs: number
  ): Promise<'extended' | 'missing'> {
    try {
      await this.sandboxSdk.setTimeout(sandboxId, timeoutMs, {
        requestTimeoutMs: this.requestTimeoutMs,
      });
      return 'extended';
    } catch (error) {
      if (!isNotFoundError(error)) throw error;
      // Paused by idle timeout or killed elsewhere: the cached handle is stale.
      this.connectedSandboxes.delete(sandboxId);
      return 'missing';
    }
  }

  async pauseSandbox(sandboxId: string): Promise<'paused' | 'missing'> {
    try {
      await this.sandboxSdk.pause(sandboxId, { requestTimeoutMs: this.requestTimeoutMs });
      this.connectedSandboxes.delete(sandboxId);
      return 'paused';
    } catch (error) {
      if (!isNotFoundError(error)) throw error;
      this.connectedSandboxes.delete(sandboxId);
      return 'missing';
    }
  }

  async killSandbox(sandboxId: string): Promise<'killed' | 'missing'> {
    try {
      // e2b 2.28 resolves `false` (instead of throwing) when the sandbox does not exist.
      const wasKilled = await this.sandboxSdk.kill(sandboxId, {
        requestTimeoutMs: this.requestTimeoutMs,
      });
      return wasKilled ? 'killed' : 'missing';
    } catch (error) {
      if (isNotFoundError(error)) return 'missing';
      throw error;
    } finally {
      this.connectedSandboxes.delete(sandboxId);
    }
  }

  async writeFiles(sandboxId: string, files: { path: string; content: string }[]): Promise<void> {
    if (files.length === 0) return;
    const sandbox = await this.getConnectedSandbox(sandboxId);
    await sandbox.files.write(
      files.map((file) => ({ path: file.path, data: file.content })),
      { requestTimeoutMs: this.requestTimeoutMs }
    );
  }

  async deleteFiles(sandboxId: string, paths: string[]): Promise<void> {
    if (paths.length === 0) return;
    const sandbox = await this.getConnectedSandbox(sandboxId);
    for (const path of paths) {
      try {
        await sandbox.files.remove(path, { requestTimeoutMs: this.requestTimeoutMs });
      } catch (error) {
        // The file is already gone, which is what we wanted.
        if (!isNotFoundError(error)) throw error;
      }
    }
  }

  async runCommand(
    sandboxId: string,
    input: { command: string; cwd: string; timeoutMs: number; envs?: Record<string, string> }
  ): Promise<SandboxCommandResult> {
    const sandbox = await this.getConnectedSandbox(sandboxId);
    try {
      const result = await sandbox.commands.run(input.command, {
        cwd: input.cwd,
        envs: input.envs,
        timeoutMs: input.timeoutMs,
        requestTimeoutMs: this.requestTimeoutMs,
      });
      return { exitCode: result.exitCode, stdout: result.stdout, stderr: result.stderr };
    } catch (error) {
      // A non-zero exit is a normal outcome for install or probe; the caller reads the exit code.
      if (error instanceof CommandExitError) {
        return { exitCode: error.exitCode, stdout: error.stdout, stderr: error.stderr };
      }
      // A timeout or dropped connection has no exit code; report it as a failed command too.
      return { exitCode: COMMAND_ABORTED_EXIT_CODE, stdout: '', stderr: describeError(error) };
    }
  }

  async startBackgroundCommand(
    sandboxId: string,
    input: {
      command: string;
      cwd: string;
      envs?: Record<string, string>;
      onStderr?(text: string): void;
    }
  ): Promise<void> {
    const sandbox = await this.getConnectedSandbox(sandboxId);
    // Long-running dev server: disable the command timeout (a finite timeoutMs rejects later,
    // off the await, as an unhandled rejection that crashes the worker). Do not await
    // completion, and swallow the late error: the probe decides whether the server is up.
    void sandbox.commands
      .run(input.command, {
        background: true,
        cwd: input.cwd,
        envs: input.envs,
        timeoutMs: 0,
        requestTimeoutMs: this.requestTimeoutMs,
        onStderr: (text: string) => input.onStderr?.(text),
      })
      .catch(() => {});
  }

  async getPreviewHost(sandboxId: string, port: number): Promise<string> {
    const sandbox = await this.getConnectedSandbox(sandboxId);
    return sandbox.getHost(port);
  }

  private async getConnectedSandbox(sandboxId: string): Promise<Sandbox> {
    const cached = this.connectedSandboxes.get(sandboxId);
    if (cached) return cached;
    await this.connectToSandbox(sandboxId);
    const connected = this.connectedSandboxes.get(sandboxId);
    if (!connected) throw new Error(`Sandbox ${sandboxId} is not available.`);
    return connected;
  }
}

export function createE2bSandboxGateway(): SandboxGateway {
  return new E2bSandboxGateway({ secure: serviceConfiguration.e2bSecure });
}
