// Everything a preview worker needs from a sandbox provider; E2B implements it in spec 08.
export type SandboxRuntimeState = 'running' | 'paused' | 'missing';

export type SandboxCommandResult = {
  exitCode: number;
  stdout: string;
  stderr: string;
};

export interface SandboxGateway {
  createSandbox(input: {
    templateAlias: string;
    metadata: Record<string, string>;
    timeoutMs: number;
  }): Promise<{ sandboxId: string }>;
  getSandboxState(sandboxId: string): Promise<SandboxRuntimeState>;
  connectToSandbox(sandboxId: string): Promise<'connected' | 'missing'>; // resumes a paused sandbox
  extendSandboxTimeout(sandboxId: string, timeoutMs: number): Promise<'extended' | 'missing'>;
  pauseSandbox(sandboxId: string): Promise<'paused' | 'missing'>;
  killSandbox(sandboxId: string): Promise<'killed' | 'missing'>;
  writeFiles(sandboxId: string, files: { path: string; content: string }[]): Promise<void>;
  deleteFiles(sandboxId: string, paths: string[]): Promise<void>;
  runCommand(
    sandboxId: string,
    input: {
      command: string;
      cwd: string;
      timeoutMs: number;
      envs?: Record<string, string>;
    }
  ): Promise<SandboxCommandResult>;
  startBackgroundCommand(
    sandboxId: string,
    input: {
      command: string;
      cwd: string;
      envs?: Record<string, string>;
      onStderr?(this: void, text: string): void;
    }
  ): Promise<void>;
  getPreviewHost(sandboxId: string, port: number): Promise<string>;
}
