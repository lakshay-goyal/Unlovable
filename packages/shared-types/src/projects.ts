import type {
  CodeGenerationStreamEvent,
  GeneratedCodeFile,
  GeneratedPlan,
  PlanMode,
  QueryMeaning,
  TechStack,
} from './index.js';

export const turnKinds = ['create', 'edit', 'repair', 'revert'] as const;
export type TurnKind = (typeof turnKinds)[number];
export const turnStatuses = ['queued', 'running', 'completed', 'failed', 'cancelled'] as const;
export type TurnStatus = (typeof turnStatuses)[number];
export const turnFailureReasons = [
  'llm_timeout',
  'llm_truncated',
  'llm_provider_error',
  'edit_apply_failed',
  'no_changes',
  'conflict',
  'stale_job',
  'dead_letter',
  'internal_error',
] as const;
export type TurnFailureReason = (typeof turnFailureReasons)[number];
export const revisionSources = ['create', 'edit', 'repair', 'revert'] as const;
export type RevisionSource = (typeof revisionSources)[number];
export const revisionBuildStatuses = ['unknown', 'passing', 'failing'] as const;
export type RevisionBuildStatus = (typeof revisionBuildStatuses)[number];
export const previewSessionStatuses = ['creating', 'ready', 'paused', 'stopped', 'failed'] as const;
export type PreviewSessionStatus = (typeof previewSessionStatuses)[number];
export const previewEnsureReasons = [
  'warm_for_create',
  'revision_committed',
  'user_opened_project',
  'heartbeat_resume',
  'legacy_restore',
] as const;
export type PreviewEnsureReason = (typeof previewEnsureReasons)[number];

// ----- DTOs returned by the backend -----
export type RevisionSummary = {
  id: string;
  projectId: string;
  number: number;
  parentRevisionId: string | null;
  turnId: string | null;
  source: RevisionSource;
  fileCount: number;
  bytes: number;
  sha256: string;
  buildStatus: RevisionBuildStatus;
  createdAt: string;
};
export type PreviewSessionSummary = {
  id: string;
  projectId: string;
  revisionId: string | null;
  status: PreviewSessionStatus;
  previewUrl: string | null;
  lastHeartbeatAt: string | null;
  readyAt: string | null;
  pausedAt: string | null;
  errorMessage: string | null;
};
export type ProjectSummary = {
  id: string;
  name: string;
  techStack: TechStack;
  headRevisionId: string | null;
  headRevisionNumber: number | null;
  activePreviewStatus: PreviewSessionStatus | null;
  createdAt: string;
  updatedAt: string;
};
type ProjectDetail = ProjectSummary & {
  defaultThreadId: string;
  originPlanId: string | null;
  headRevision: RevisionSummary | null;
  activePreview: PreviewSessionSummary | null;
};
export type TurnSummary = {
  id: string;
  projectId: string;
  threadId: string;
  kind: TurnKind;
  status: TurnStatus;
  userMessage: string;
  assistantSummary: string | null;
  baseRevisionId: string | null;
  resultRevisionId: string | null;
  parentTurnId: string | null;
  repairAttempt: number;
  failureReason: TurnFailureReason | null;
  errorMessage: string | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
};

// ----- Request / response bodies -----
export type CreateTurnRequestBody = { message: string; threadId?: string };
export type CreateTurnResponseData = { turn: TurnSummary; eventsUrl: string };
export type RevertRevisionResponseData = {
  turn: TurnSummary;
  revision: RevisionSummary;
};
export type RevisionFilesResponseData = {
  revision: RevisionSummary;
  files: GeneratedCodeFile[];
};
export type RevisionDiffResponseData = {
  revisionId: string;
  patch: string | null;
};
export type StopPreviewResponseData = { queued: boolean };
/** `GET /api/projects/:projectId/preview`: the active preview session, if any. */
export type ProjectPreviewResponseData = { preview: PreviewSessionSummary | null };
export type EnsurePreviewResponseData = {
  preview: PreviewSessionSummary | null;
  queued: boolean;
};
export type PreviewHeartbeatAction = 'none' | 'resume_queued' | 'ensure_queued';
export type PreviewHeartbeatResponseData = {
  preview: PreviewSessionSummary | null;
  action: PreviewHeartbeatAction;
  nextHeartbeatInMs: number;
};
export type ProjectsListResponseData = { projects: ProjectSummary[] };
export type ProjectDetailResponseData = { project: ProjectDetail };
export type TurnsListResponseData = {
  turns: TurnSummary[];
  /** Pass as `beforeTurnId` to load the next older page; null on the last page. */
  nextBeforeTurnId: string | null;
};
export type RevisionsListResponseData = { revisions: RevisionSummary[] };

// ----- Durable job payloads (the "payload" inside a JobEnvelope) -----
export type PlanGenerateJobPayload = {
  kind: 'plan.generate';
  planId: string;
  userId: string;
  prompt: string;
  techStack: TechStack;
  mode: PlanMode;
  createdAt: string;
};
export type CodegenCreateJobPayload = {
  kind: 'codegen.create';
  projectId: string;
  threadId: string;
  turnId: string;
  codeGenerationId: string;
  planId: string;
  userId: string;
  prompt: string;
  techStack: TechStack;
  mode: PlanMode;
  generatedPlan: GeneratedPlan;
  queryMeaning: QueryMeaning | null;
};
export type CodegenEditJobPayload = {
  kind: 'codegen.edit';
  projectId: string;
  threadId: string;
  turnId: string;
  userId: string;
  baseRevisionId: string;
  userMessage: string;
  techStack: TechStack;
};
export type CodegenRepairJobPayload = {
  kind: 'codegen.repair';
  projectId: string;
  threadId: string;
  turnId: string;
  parentTurnId: string;
  userId: string;
  baseRevisionId: string;
  repairAttempt: number;
  errorText: string;
  techStack: TechStack;
};
export type CodegenJobPayload =
  | CodegenCreateJobPayload
  | CodegenEditJobPayload
  | CodegenRepairJobPayload;
export type PreviewEnsureJobPayload = {
  kind: 'preview.ensure';
  projectId: string;
  userId: string;
  revisionId: string | null;
  triggeredByTurnId: string | null;
  reason: PreviewEnsureReason;
};
export type PreviewStopJobPayload = {
  kind: 'preview.stop';
  projectId: string;
  userId: string;
  reason: 'user_requested' | 'project_archived' | 'create_failed';
};
export type PreviewJobPayload = PreviewEnsureJobPayload | PreviewStopJobPayload;

// ----- Project event stream (stream:events:project:{projectId}) -----
export type EditApplyStrategy =
  | 'exact'
  | 'whitespace'
  | 'fuzzy'
  | 'self_correct'
  | 'file_rewrite'
  | 'create'
  | 'delete';
export type PreviewProgressStatus = PreviewSessionStatus | 'installing' | 'starting' | 'applying';
export type ProjectStreamEvent =
  | {
      type: 'turn_queued';
      projectId: string;
      turnId: string;
      kind: TurnKind;
      createdAt: string;
    }
  | {
      type: 'turn_started';
      projectId: string;
      turnId: string;
      kind: TurnKind;
      createdAt: string;
    }
  | {
      type: 'llm_delta';
      projectId: string;
      turnId: string;
      chunkIndex: number;
      delta: string;
      createdAt: string;
    }
  | {
      type: 'edit_applied';
      projectId: string;
      turnId: string;
      path: string;
      strategy: EditApplyStrategy;
      createdAt: string;
    }
  | {
      type: 'edit_failed';
      projectId: string;
      turnId: string;
      path: string;
      reason: string;
      createdAt: string;
    }
  | {
      type: 'revision_committed';
      projectId: string;
      turnId: string | null;
      revisionId: string;
      revisionNumber: number;
      source: RevisionSource;
      fileCount: number;
      changedPaths: string[];
      createdAt: string;
    }
  | {
      type: 'turn_completed';
      projectId: string;
      turnId: string;
      revisionId: string | null;
      summary: string | null;
      createdAt: string;
    }
  | {
      type: 'turn_failed';
      projectId: string;
      turnId: string;
      reason: TurnFailureReason;
      message: string;
      createdAt: string;
    }
  | {
      type: 'preview_status';
      projectId: string;
      revisionId: string | null;
      status: PreviewProgressStatus;
      message: string;
      createdAt: string;
    }
  | {
      type: 'preview_ready';
      projectId: string;
      revisionId: string;
      sandboxId: string;
      previewUrl: string;
      createdAt: string;
    }
  | {
      type: 'preview_failed';
      projectId: string;
      revisionId: string | null;
      message: string;
      willRepair: boolean;
      createdAt: string;
    }
  | {
      type: 'stage_log';
      projectId: string;
      turnId: string | null;
      stage: string;
      level: 'debug' | 'info' | 'warn' | 'error';
      message: string;
      createdAt: string;
    };

export type { CodeGenerationStreamEvent };
