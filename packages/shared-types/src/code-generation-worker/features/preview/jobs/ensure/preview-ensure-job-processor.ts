import type {
  Clock,
  JobHandlerContext,
  JobQueueProducer,
  RedisLockProvider,
} from '../../../../../durable-job-runtime/queue/job-queue-types';
import type {
  CodegenJobPayload,
  PreviewEnsureJobPayload,
  PreviewJobPayload,
  ProjectStreamEvent,
} from '../../../../../index';
import type { RevisionStore } from '../../../../../project-revisions/revision-types';
import type { CodegenPreviewTemplate } from '../../../../../service-integrations/constants/codegen';
import type { ServiceConfiguration } from '../../../../config/service-config';
import type { ProjectRecord, TurnRepository } from '../../../turns/turn-repository';
import type { RepeatingTimer } from '../../locking/job-keepalive-ticker';
import type { PreviewJobLockContract as PreviewJobLock } from '../../locking/preview-job-lock';
import type {
  DevServerControllerContract as DevServerController,
  PublishPreviewStageLog,
} from '../../sandbox/dev-server-controller';
import type { SandboxGateway } from '../../sandbox-gateway';
import type { LegacyCodegenPreviewMirrorContract as LegacyCodegenPreviewMirror } from '../../sessions/legacy-codegen-preview-mirror';
import type {
  PreviewSessionRecord,
  PreviewSessionRepository,
} from '../../sessions/preview-session-repository';

export type PreviewProcessorDependencies = {
  sessionRepository: PreviewSessionRepository;
  sandboxGateway: SandboxGateway;
  revisionStore: RevisionStore;
  turnRepository: TurnRepository;
  lockProvider: RedisLockProvider;
  codegenJobQueue: JobQueueProducer<CodegenJobPayload>;
  /** Follow-up ensures for a HEAD that moved while a job held the project lock. */
  previewJobQueue: JobQueueProducer<PreviewJobPayload>;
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

type EnsureJobProgress = {
  session: PreviewSessionRecord | null;
  sandboxId: string | null;
  /** Sandboxes of sessions this job closed; killed before a new sandbox is created. */
  leftoverSandboxIds: string[];
  /** True when the sandbox already showed a revision (reused or resumed), so only a diff is written. */
  wasSandboxReused: boolean;
  wasSandboxJustStarted: boolean;
  didInstall: boolean;
  /** Build config changed; a dev server that reloads its own config can hang, so it is restarted. */
  didChangeBuildConfig: boolean;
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
