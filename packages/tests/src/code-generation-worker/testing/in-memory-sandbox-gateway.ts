import type {
  SandboxCommandResult,
  SandboxGateway,
  SandboxRuntimeState,
} from '@repo/shared-types/code-generation-worker/features/preview/sandbox-gateway';

type InMemorySandbox = {
  state: Exclude<SandboxRuntimeState, 'missing'>;
  templateAlias: string;
  metadata: Record<string, string>;
  timeoutMs: number;
  files: Map<string, string>;
};

const successfulCommand: SandboxCommandResult = { exitCode: 0, stdout: '', stderr: '' };

/** Sandbox gateway backed by a Map; commands succeed unless a scripted substring matches. */
export class InMemorySandboxGateway implements SandboxGateway {
  readonly sandboxes = new Map<string, InMemorySandbox>();
  readonly startedBackgroundCommands: Array<{ sandboxId: string; command: string; cwd: string }> =
    [];
  private readonly scriptedResults: Array<{
    matchSubstring: string;
    result: SandboxCommandResult;
  }> = [];
  private nextSandboxNumber = 1;

  get pausedSandboxIds(): string[] {
    return [...this.sandboxes.entries()]
      .filter(([, sandbox]) => sandbox.state === 'paused')
      .map(([sandboxId]) => sandboxId);
  }

  scriptCommandResult(matchSubstring: string, result: SandboxCommandResult): void {
    this.scriptedResults.push({ matchSubstring, result });
  }

  markSandboxMissing(sandboxId: string): void {
    this.sandboxes.delete(sandboxId);
  }

  async createSandbox(input: {
    templateAlias: string;
    metadata: Record<string, string>;
    timeoutMs: number;
  }): Promise<{ sandboxId: string }> {
    const sandboxId = `sandbox-${this.nextSandboxNumber}`;
    this.nextSandboxNumber += 1;
    this.sandboxes.set(sandboxId, { state: 'running', ...input, files: new Map() });
    return { sandboxId };
  }

  async getSandboxState(sandboxId: string): Promise<SandboxRuntimeState> {
    return this.sandboxes.get(sandboxId)?.state ?? 'missing';
  }

  async connectToSandbox(sandboxId: string): Promise<'connected' | 'missing'> {
    const sandbox = this.sandboxes.get(sandboxId);
    if (!sandbox) return 'missing';
    sandbox.state = 'running';
    return 'connected';
  }

  async extendSandboxTimeout(
    sandboxId: string,
    timeoutMs: number
  ): Promise<'extended' | 'missing'> {
    const sandbox = this.sandboxes.get(sandboxId);
    if (!sandbox) return 'missing';
    sandbox.timeoutMs = timeoutMs;
    return 'extended';
  }

  async pauseSandbox(sandboxId: string): Promise<'paused' | 'missing'> {
    const sandbox = this.sandboxes.get(sandboxId);
    if (!sandbox) return 'missing';
    sandbox.state = 'paused';
    return 'paused';
  }

  async killSandbox(sandboxId: string): Promise<'killed' | 'missing'> {
    return this.sandboxes.delete(sandboxId) ? 'killed' : 'missing';
  }

  async writeFiles(sandboxId: string, files: { path: string; content: string }[]): Promise<void> {
    const sandbox = this.requireSandbox(sandboxId);
    for (const file of files) sandbox.files.set(file.path, file.content);
  }

  async deleteFiles(sandboxId: string, paths: string[]): Promise<void> {
    const sandbox = this.requireSandbox(sandboxId);
    for (const path of paths) sandbox.files.delete(path);
  }

  async runCommand(
    sandboxId: string,
    input: { command: string; cwd: string; timeoutMs: number; envs?: Record<string, string> }
  ): Promise<SandboxCommandResult> {
    this.requireSandbox(sandboxId);
    const scripted = this.scriptedResults.find((entry) =>
      input.command.includes(entry.matchSubstring)
    );
    return scripted?.result ?? successfulCommand;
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
    this.requireSandbox(sandboxId);
    this.startedBackgroundCommands.push({ sandboxId, command: input.command, cwd: input.cwd });
  }

  async getPreviewHost(sandboxId: string, port: number): Promise<string> {
    this.requireSandbox(sandboxId);
    return `${port}-${sandboxId}.sandbox.test`;
  }

  /** Reads a sandbox's file, for assertions. */
  readFile(sandboxId: string, path: string): string | undefined {
    return this.sandboxes.get(sandboxId)?.files.get(path);
  }

  private requireSandbox(sandboxId: string): InMemorySandbox {
    const sandbox = this.sandboxes.get(sandboxId);
    if (!sandbox) throw new Error(`Sandbox ${sandboxId} is missing.`);
    return sandbox;
  }
}
