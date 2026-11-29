import type { RepeatingTimer } from './job-keepalive-ticker';
import type { SandboxGateway } from './sandbox-gateway';
import type { RedisLockProvider } from '../../../durable-job-runtime/job-queue-types';

export type PreviewJobLockDependencies = {
  lockProvider: RedisLockProvider;
  sandboxGateway: SandboxGateway;
  createRepeatingTimer: () => RepeatingTimer;
  configuration: { previewLockTtlMs: number; previewSandboxIdleTimeoutMs: number };
};

export interface PreviewJobLockContract {
  keepSandboxAlive(sandboxId: string): void;
  throwIfLockWasLost(): void;
  release(): Promise<void>;
}
