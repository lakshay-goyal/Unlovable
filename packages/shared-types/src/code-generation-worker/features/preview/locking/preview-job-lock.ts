import type { RepeatingTimer } from './job-keepalive-ticker';
import type { RedisLockProvider } from '../../../../durable-job-runtime/queue/job-queue-types';
import type { SandboxGateway } from '../sandbox-gateway';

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
