import type { CodegenPreviewTemplate } from '../../../config/constants/codegen';
import type {
  CodegenJobPayload,
  PreviewEnsureJobPayload,
  ProjectStreamEvent,
} from '../../../index';
import type {
  Clock,
  JobHandlerContext,
  JobQueueProducer,
  RedisLockProvider,
} from '../../../pipeline-runtime/job-queue-types';
import type { RevisionStore } from '../../../revisions/revision-types';
import type { ServiceConfiguration } from '../../config/service-config';
import type { ProjectRecord, TurnRepository } from '../turns/turn-repository';
import type {
  DevServerControllerContract as DevServerController,
  PublishPreviewStageLog,
} from './dev-server-controller';
import type { RepeatingTimer } from './job-keepalive-ticker';
import type { LegacyCodegenPreviewMirrorContract as LegacyCodegenPreviewMirror } from './legacy-codegen-preview-mirror';
import type { PreviewJobLockContract as PreviewJobLock } from './preview-job-lock';
import type { PreviewSessionRecord, PreviewSessionRepository } from './preview-session-repository';
import type { SandboxGateway } from './sandbox-gateway';

export type PreviewProcessorDependencies = {
  sessionRepository: PreviewSessionRepository;
  sandboxGateway: SandboxGateway;
  revisionStore: RevisionStore;
  turnRepository: TurnRepository;
  lockProvider: RedisLockProvider;
  codegenJobQueue: JobQueueProducer<CodegenJobPayload>;
  publishProjectEventSafely: (event: ProjectStreamEvent) => Promise<void>;
  legacyMirror: LegacyCodegenPreviewMirror;
  createDevServerController: (publishStageLog: PublishPreviewStageLog) => DevServerController;
  createRepeatingTimer: () => RepeatingTimer;
  clock: Clock;
  configuration: Pick<
    ServiceConfiguration,
    | 'previewLockTtlMs'
    | 'previewSandboxIdleTimeoutMs'
    | 'previewInstallTimeoutMs'
    | 'previewProbeTimeoutMs'
    | 'previewMaxRepairAttempts'
  >;
};

export type EnsureJobProgress = {
  session: PreviewSessionRecord | null;
  sandboxId: string | null;
  /** Sandboxes of sessions this job closed; killed before a new sandbox is created. */
  leftoverSandboxIds: string[];
  /** True when the sandbox already showed a revision (reused or resumed), so only a diff is written. */
  wasSandboxReused: boolean;
  wasSandboxJustStarted: boolean;
  didInstall: boolean;
  /** True once this job restarted the dev server, so its stderr tail belongs to this job. */
  didRestartDevServer: boolean;
  installOutput: string;
  /** The package.json fingerprint the session may record once the preview is reported. */
  packageJsonSha256ToRecord: string | null;
  previewHost: string | null;
};

export type EnsureJob = {
  payload: PreviewEnsureJobPayload;
  context: JobHandlerContext;
  lock: PreviewJobLock;
  project: ProjectRecord;
  targetRevisionId: string | null;
  template: CodegenPreviewTemplate;
  templateAlias: string;
  devServer: DevServerController;
  progress: EnsureJobProgress;
};
