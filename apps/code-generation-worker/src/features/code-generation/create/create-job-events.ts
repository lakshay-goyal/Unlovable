/**
 * Builds every event the create worker publishes (spec 06 of feature 001-architecture-revamp,
 * Contracts "Events published by the create processor"). One small function per event keeps the
 * processor's main flow readable. Legacy events go to the web playground's code generation stream;
 * project events go to the new project stream. Called by `create-job-processor.ts`.
 */

/**
 * Builds every event the create worker publishes (spec 06 of feature 001-architecture-revamp,
 * Contracts "Events published by the create processor"). One small function per event keeps the
 * processor's main flow readable. Legacy events go to the web playground's code generation stream;
 * project events go to the new project stream. Called by `create-job-processor.ts`.
 */
/**
 * Builds every event the create worker publishes (spec 06 of feature 001-architecture-revamp,
 * Contracts "Events published by the create processor"). One small function per event keeps the
 * processor's main flow readable. Legacy events go to the web playground's code generation stream;
 * project events go to the new project stream. Called by `create-job-processor.ts`.
 */
/**
 * Builds every event the create worker publishes (spec 06 of feature 001-architecture-revamp,
 * Contracts "Events published by the create processor"). One small function per event keeps the
 * processor's main flow readable. Legacy events go to the web playground's code generation stream;
 * project events go to the new project stream. Called by `create-job-processor.ts`.
 */
import type { TurnFailureReason } from '@repo/shared-types';
import type {
  CreateJobEventContext,
  LegacyEventOf,
  ProjectEventOf,
} from '@repo/shared-types/code-generation-worker/features/code-generation/create/create-job-events';
import type { CommittedRevision } from '@repo/shared-types/project-revisions/revision-types';

function legacyEventIds(context: CreateJobEventContext) {
  return {
    jobId: context.jobId,
    codeGenerationId: context.payload.codeGenerationId,
    planId: context.payload.planId,
    workerId: context.workerName,
  };
}

export function buildLegacyClaimedEvent(context: CreateJobEventContext): LegacyEventOf<'claimed'> {
  return {
    type: 'claimed',
    ...legacyEventIds(context),
    message: 'Worker started generating code.',
    createdAt: context.createdAt,
  };
}

export function buildTurnStartedEvent(
  context: CreateJobEventContext
): ProjectEventOf<'turn_started'> {
  return {
    type: 'turn_started',
    projectId: context.payload.projectId,
    turnId: context.payload.turnId,
    kind: 'create',
    createdAt: context.createdAt,
  };
}

export function buildLegacySandboxUnsupportedEvent(
  context: CreateJobEventContext,
  message: string
): LegacyEventOf<'sandbox_status'> {
  return {
    type: 'sandbox_status',
    ...legacyEventIds(context),
    status: 'unsupported',
    message,
    createdAt: context.createdAt,
  };
}

export function buildLegacyArtifactMetadataEvent(
  context: CreateJobEventContext,
  metadata: { artifactId: string | null; title: string | null }
): LegacyEventOf<'artifact_metadata'> {
  return {
    type: 'artifact_metadata',
    ...legacyEventIds(context),
    artifactId: metadata.artifactId ?? context.payload.codeGenerationId,
    title: metadata.title ?? 'Generated code',
    createdAt: context.createdAt,
  };
}

export function buildLegacyXmlChunkEvent(
  context: CreateJobEventContext,
  chunk: { chunkIndex: number; delta: string }
): LegacyEventOf<'xml_chunk'> {
  return {
    type: 'xml_chunk',
    ...legacyEventIds(context),
    chunkIndex: chunk.chunkIndex,
    delta: chunk.delta,
    createdAt: context.createdAt,
  };
}

export function buildLegacyStageLogWarningEvent(
  context: CreateJobEventContext,
  warning: { stage: string; message: string; metadata: Record<string, string | number> }
): LegacyEventOf<'stage_log'> {
  return {
    type: 'stage_log',
    ...legacyEventIds(context),
    stage: warning.stage,
    level: 'warn',
    message: warning.message,
    metadata: warning.metadata,
    createdAt: context.createdAt,
  };
}

export function buildRevisionCommittedEvent(
  context: CreateJobEventContext,
  committed: CommittedRevision
): ProjectEventOf<'revision_committed'> {
  return {
    type: 'revision_committed',
    projectId: context.payload.projectId,
    turnId: context.payload.turnId,
    revisionId: committed.revisionId,
    revisionNumber: committed.revisionNumber,
    source: 'create',
    fileCount: committed.fileCount,
    changedPaths: committed.changedPaths,
    createdAt: context.createdAt,
  };
}

export function buildTurnCompletedEvent(
  context: CreateJobEventContext,
  completion: { revisionId: string; summary: string }
): ProjectEventOf<'turn_completed'> {
  return {
    type: 'turn_completed',
    projectId: context.payload.projectId,
    turnId: context.payload.turnId,
    revisionId: completion.revisionId,
    summary: completion.summary,
    createdAt: context.createdAt,
  };
}

export function buildLegacyCompletedEvent(
  context: CreateJobEventContext,
  counts: { filesCount: number; actionsCount: number }
): LegacyEventOf<'completed'> {
  return {
    type: 'completed',
    ...legacyEventIds(context),
    filesCount: counts.filesCount,
    actionsCount: counts.actionsCount,
    createdAt: context.createdAt,
  };
}

export function buildTurnFailedEvent(input: {
  projectId: string;
  turnId: string;
  reason: TurnFailureReason;
  message: string;
  createdAt: string;
}): ProjectEventOf<'turn_failed'> {
  return { type: 'turn_failed', ...input };
}

export function buildLegacyErrorEvent(input: {
  jobId: string;
  codeGenerationId: string;
  planId: string;
  workerId: string;
  message: string;
  createdAt: string;
}): LegacyEventOf<'error'> {
  return { type: 'error', ...input };
}
