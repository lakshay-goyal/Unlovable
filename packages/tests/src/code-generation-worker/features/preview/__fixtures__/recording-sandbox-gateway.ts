/**
 * Test-only sandbox for spec 08: the spec 00 in-memory gateway plus a record of what happened
 * inside the sandbox (commands run, background processes started, files written, timeouts
 * extended) and switches for the failures the spec talks about (E2B quota on create, a sandbox
 * vanishing on connect, a kill that errors, a hook that runs before a matching command).
 */

/**
 * Test-only sandbox for spec 08: the spec 00 in-memory gateway plus a record of what happened
 * inside the sandbox (commands run, background processes started, files written, timeouts
 * extended) and switches for the failures the spec talks about (E2B quota on create, a sandbox
 * vanishing on connect, a kill that errors, a hook that runs before a matching command).
 */
/**
 * Test-only sandbox for spec 08: the spec 00 in-memory gateway plus a record of what happened
 * inside the sandbox (commands run, background processes started, files written, timeouts
 * extended) and switches for the failures the spec talks about (E2B quota on create, a sandbox
 * vanishing on connect, a kill that errors, a hook that runs before a matching command).
 */
/**
 * Test-only sandbox for spec 08: the spec 00 in-memory gateway plus a record of what happened
 * inside the sandbox (commands run, background processes started, files written, timeouts
 * extended) and switches for the failures the spec talks about (E2B quota on create, a sandbox
 * vanishing on connect, a kill that errors, a hook that runs before a matching command).
 */
import { InMemorySandboxGateway } from '../../../testing/in-memory-sandbox-gateway';

import type { SandboxCommandResult } from '@repo/shared-types/code-generation-worker/features/preview/sandbox-gateway';

export type RanCommand = {
  sandboxId: string;
  command: string;
  cwd: string;
  timeoutMs: number;
  envs?: Record<string, string>;
};
export type StartedBackgroundProcess = {
  sandboxId: string;
  command: string;
  cwd: string;
  envs?: Record<string, string>;
  onStderr?(text: string): void;
};

export class RecordingSandboxGateway extends InMemorySandboxGateway {
  /** One line per sandbox action, in order: `run:<command>`, `start:<command>`, `write:<path>`, `delete:<path>`. */
  readonly timeline: string[] = [];
  readonly ranCommands: RanCommand[] = [];
  readonly startedProcesses: StartedBackgroundProcess[] = [];
  readonly createdSandboxIds: string[] = [];
  readonly killedSandboxIds: string[] = [];
  readonly writtenPaths: string[] = [];
  readonly deletedPaths: string[] = [];
  readonly extendedTimeouts: Array<{ sandboxId: string; timeoutMs: number }> = [];
  /** Text every new background process writes to stderr right after it starts. */
  stderrOnStart: string[] = [];
  private nextCreateError: Error | null = null;
  private killError: Error | null = null;
  private readonly missingOnConnect = new Set<string>();
  private readonly commandHooks: Array<{ matchSubstring: string; hook: () => Promise<void> }> = [];

  failNextCreateWith(error: Error): void {
    this.nextCreateError = error;
  }

  failKillsWith(error: Error): void {
    this.killError = error;
  }

  /** The sandbox reports its state normally but is gone by the time someone connects. */
  vanishOnConnect(sandboxId: string): void {
    this.missingOnConnect.add(sandboxId);
  }

  /** Runs `hook` just before any command containing `matchSubstring` (e.g. to fire the keep-alive mid-install). */
  beforeCommand(matchSubstring: string, hook: () => Promise<void>): void {
    this.commandHooks.push({ matchSubstring, hook });
  }

  /** Puts a sandbox into the fake as if E2B had created it earlier (e.g. by a previous job). */
  seedSandbox(
    sandboxId: string,
    state: 'running' | 'paused',
    files: Record<string, string> = {}
  ): void {
    this.sandboxes.set(sandboxId, {
      state,
      templateAlias: 'unlovable-vite-dev',
      metadata: {},
      timeoutMs: 0,
      files: new Map(Object.entries(files)),
    });
  }

  override async createSandbox(input: {
    templateAlias: string;
    metadata: Record<string, string>;
    timeoutMs: number;
  }): Promise<{ sandboxId: string }> {
    if (this.nextCreateError) {
      const error = this.nextCreateError;
      this.nextCreateError = null;
      throw error;
    }
    const created = await super.createSandbox(input);
    this.createdSandboxIds.push(created.sandboxId);
    return created;
  }

  override async connectToSandbox(sandboxId: string): Promise<'connected' | 'missing'> {
    if (this.missingOnConnect.has(sandboxId)) {
      this.sandboxes.delete(sandboxId);
      return 'missing';
    }
    return super.connectToSandbox(sandboxId);
  }

  override async extendSandboxTimeout(
    sandboxId: string,
    timeoutMs: number
  ): Promise<'extended' | 'missing'> {
    this.extendedTimeouts.push({ sandboxId, timeoutMs });
    return super.extendSandboxTimeout(sandboxId, timeoutMs);
  }

  override async killSandbox(sandboxId: string): Promise<'killed' | 'missing'> {
    if (this.killError) throw this.killError;
    this.killedSandboxIds.push(sandboxId);
    return super.killSandbox(sandboxId);
  }

  override async writeFiles(
    sandboxId: string,
    files: { path: string; content: string }[]
  ): Promise<void> {
    for (const file of files) {
      this.writtenPaths.push(file.path);
      this.timeline.push(`write:${file.path}`);
    }
    return super.writeFiles(sandboxId, files);
  }

  override async deleteFiles(sandboxId: string, paths: string[]): Promise<void> {
    for (const path of paths) {
      this.deletedPaths.push(path);
      this.timeline.push(`delete:${path}`);
    }
    return super.deleteFiles(sandboxId, paths);
  }

  override async runCommand(
    sandboxId: string,
    input: { command: string; cwd: string; timeoutMs: number; envs?: Record<string, string> }
  ): Promise<SandboxCommandResult> {
    for (const entry of this.commandHooks) {
      if (input.command.includes(entry.matchSubstring)) await entry.hook();
    }
    this.ranCommands.push({ sandboxId, ...input });
    this.timeline.push(`run:${input.command}`);
    return super.runCommand(sandboxId, input);
  }

  override async startBackgroundCommand(
    sandboxId: string,
    input: {
      command: string;
      cwd: string;
      envs?: Record<string, string>;
      onStderr?(text: string): void;
    }
  ): Promise<void> {
    this.startedProcesses.push({ sandboxId, ...input });
    this.timeline.push(`start:${input.command}`);
    await super.startBackgroundCommand(sandboxId, input);
    for (const text of this.stderrOnStart) input.onStderr?.(text);
  }

  /** All file paths a sandbox currently holds, sorted. */
  listFiles(sandboxId: string): string[] {
    return [...(this.sandboxes.get(sandboxId)?.files.keys() ?? [])].sort();
  }

  /** Commands whose text contains `substring`. */
  commandsContaining(substring: string): RanCommand[] {
    return this.ranCommands.filter((entry) => entry.command.includes(substring));
  }
}
