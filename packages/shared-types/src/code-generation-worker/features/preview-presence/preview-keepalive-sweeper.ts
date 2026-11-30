import type { PresenceSessionRepository } from './presence-session-repository';
import type { Clock } from '../../../durable-job-runtime/queue/job-queue-types';
import type { ProjectStreamEvent } from '../../../index';
import type { ServiceConfiguration } from '../../config/service-config';
import type { SandboxGateway } from '../preview/sandbox-gateway';

export type KeepAliveSweepResult = {
  sessionsChecked: number;
  extended: number;
  paused: number;
  stopped: number;
  failed: number;
};

export type StopReason = 'missing' | 'paused_too_long';

export interface PreviewKeepAliveSweeperContract {
  runOneKeepAliveSweep(): Promise<KeepAliveSweepResult>;
}

export type PreviewKeepAliveSweeperDependencies = {
  presenceRepository: PresenceSessionRepository;
  sandboxGateway: SandboxGateway;
  publishProjectEventSafely: (event: ProjectStreamEvent) => Promise<void>;
  clock: Clock;
  configuration: Pick<
    ServiceConfiguration,
    'previewPresenceWindowMs' | 'previewSandboxIdleTimeoutMs' | 'previewPausedKillAfterMs'
  >;
};
