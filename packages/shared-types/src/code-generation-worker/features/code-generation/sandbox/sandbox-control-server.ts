import type {
  Clock,
  JobQueueProducer,
} from '../../../../durable-job-runtime/queue/job-queue-types';
import type {
  CodeGenerationStreamEvent,
  PreviewJobPayload,
  ProjectStreamEvent,
} from '../../../../index';
import type { VerifySandboxControlToken } from '../../../../service-integrations/plans/stream-token-secrets';
import type { SandboxGateway } from '../../preview/sandbox-gateway';
import type {
  ControlledCodeGenerationRow,
  PresenceSessionRepository,
} from '../../preview-presence/presence-session-repository';

export type LegacySandboxClient = {
  setTimeout(
    sandboxId: string,
    timeoutMs: number,
    options: { requestTimeoutMs: number }
  ): Promise<void>;
  kill(sandboxId: string, options: { requestTimeoutMs: number }): Promise<unknown>;
};

export type ProjectPreviewStatus = 'creating' | 'ready' | 'paused' | 'resuming' | 'none';

export type VerifiedControlRequest = { error: Response } | { record: ControlledCodeGenerationRow };

export type SandboxControlDependencies = {
  presenceRepository: PresenceSessionRepository;
  sandboxGateway: SandboxGateway;
  legacySandboxClient: LegacySandboxClient;
  previewJobQueue: JobQueueProducer<PreviewJobPayload>;
  verifyControlToken: VerifySandboxControlToken;
  publishProjectEventSafely: (event: ProjectStreamEvent) => Promise<void>;
  publishLegacyCodegenEventSafely: (event: CodeGenerationStreamEvent) => Promise<void>;
  clock: Clock;
  previewPresenceWindowMs: number;
  allowedOrigins: string[];
};
