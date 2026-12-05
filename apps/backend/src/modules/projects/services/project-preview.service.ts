// Business rules for a project's preview: read status, ensure, heartbeat, stop (spec 12).
// The backend never touches a sandbox: it reads preview_session rows and enqueues jobs on
// stream:jobs:preview for the Preview Manager (spec 08). Called by project-preview.controller.ts.
// Business rules for a project's preview: read status, ensure, heartbeat, stop (spec 12).
// The backend never touches a sandbox: it reads preview_session rows and enqueues jobs on
// stream:jobs:preview for the Preview Manager (spec 08). Called by project-preview.controller.ts.
// Business rules for a project's preview: read status, ensure, heartbeat, stop (spec 12).
// The backend never touches a sandbox: it reads preview_session rows and enqueues jobs on
// stream:jobs:preview for the Preview Manager (spec 08). Called by project-preview.controller.ts.
// Business rules for a project's preview: read status, ensure, heartbeat, stop (spec 12).
// The backend never touches a sandbox: it reads preview_session rows and enqueues jobs on
// stream:jobs:preview for the Preview Manager (spec 08). Called by project-preview.controller.ts.
import { systemClock } from '@repo/durable-job-runtime';
import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { env } from '@repo/utils/config/backend';
import { PREVIEW_ENSURE_DEDUPLICATE_SECONDS, buildPreviewEnsureJobId } from '@repo/utils/constants';
import { PREVIEW_QUEUE_UNAVAILABLE_MESSAGE } from '@repo/utils/constants/services/backend';

import { ConflictError, ServiceUnavailableError } from '../../../errors/api-error';
import { requireProjectOwnedByUser } from '../../../shared/projects/project-ownership.repository';
import { previewJobQueue } from '../../../shared/queues/backend-job-queues';
import { projectPreviewRepository } from '../repositories/project-preview.repository';

import type {
  PreviewEnsureReason,
  PreviewHeartbeatAction,
  PreviewHeartbeatResponseData,
  PreviewSessionSummary,
  ProjectPreviewResponseData,
  StopPreviewResponseData,
} from '@repo/shared-types';
import type { PreviewSessionRow } from '@repo/shared-types/backend/modules/projects/repositories/project-preview.repository';
import type {
  EnsurePreviewResult,
  HeartbeatFollowUp,
  OwnedProject,
  PreviewRequest,
  ProjectPreviewServiceDependencies,
  ProjectWithHead,
} from '@repo/shared-types/backend/modules/projects/services/project-preview.service';
import type { EnqueueJobResult } from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

/** What a heartbeat should do after recording presence: one `if` per row of the spec table. */
export function decideHeartbeatFollowUp(input: {
  activeSession: PreviewSessionRow | null;
  headRevisionId: string | null;
}): HeartbeatFollowUp {
  const { activeSession, headRevisionId } = input;

  // Row 1: HEAD null, any session → none (there is no code to preview yet).
  if (headRevisionId === null) return { action: 'none', shouldEnqueueEnsure: false };

  // Row 2: HEAD set, no active session → ensure_queued.
  if (activeSession === null) return { action: 'ensure_queued', shouldEnqueueEnsure: true };

  // Row 3: HEAD set, session paused → resume_queued.
  if (activeSession.status === 'paused') {
    return { action: 'resume_queued', shouldEnqueueEnsure: true };
  }

  // Row 4: HEAD set, session ready at another revision → ensure_queued (reconcile with HEAD).
  if (activeSession.status === 'ready' && activeSession.revisionId !== headRevisionId) {
    return { action: 'ensure_queued', shouldEnqueueEnsure: true };
  }

  // Row 5: ready at HEAD, or creating → none.
  return { action: 'none', shouldEnqueueEnsure: false };
}

/** Turns a database row into the API shape: dates become ISO strings, null stays null. */
export function toPreviewSessionSummary(row: PreviewSessionRow): PreviewSessionSummary {
  return {
    id: row.id,
    projectId: row.projectId,
    revisionId: row.revisionId,
    status: row.status,
    previewUrl: row.previewUrl,
    lastHeartbeatAt: toIsoStringOrNull(row.lastHeartbeatAt),
    readyAt: toIsoStringOrNull(row.readyAt),
    pausedAt: toIsoStringOrNull(row.pausedAt),
    errorMessage: row.errorMessage,
  };
}

function toIsoStringOrNull(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function toSummaryOrNull(row: PreviewSessionRow | null): PreviewSessionSummary | null {
  return row ? toPreviewSessionSummary(row) : null;
}

function errorMessageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** R3: a preview needs code, and code only exists once the first generation set HEAD. */
function assertProjectHasHeadRevision(project: OwnedProject): asserts project is ProjectWithHead {
  if (project.headRevisionId === null) {
    throw new ConflictError(
      'The project has no code yet. Wait for the first generation to finish.'
    );
  }
}

function isSessionReadyAtRevision(session: PreviewSessionRow | null, revisionId: string): boolean {
  return session?.status === 'ready' && session.revisionId === revisionId;
}

export class ProjectPreviewService {
  constructor(private readonly dependencies: ProjectPreviewServiceDependencies) {}

  async getProjectPreview(input: PreviewRequest): Promise<ProjectPreviewResponseData> {
    // Step 1: another user's or a missing project throws NotFoundError (404).
    const project = await this.dependencies.findOwnedProject(input);

    // Step 2: the one creating / ready / paused session, if any.
    const session = await this.dependencies.repository.findActivePreviewSession(project.id);

    // Step 3: map it to the API shape.
    return { preview: toSummaryOrNull(session) };
  }

  async ensureProjectPreview(input: PreviewRequest): Promise<EnsurePreviewResult> {
    // Step 1: owned project.
    const project = await this.dependencies.findOwnedProject(input);

    // Step 2: no HEAD means nothing to preview (409).
    assertProjectHasHeadRevision(project);

    // Step 3: already showing HEAD → nothing to do.
    const session = await this.dependencies.repository.findActivePreviewSession(project.id);
    if (isSessionReadyAtRevision(session, project.headRevisionId)) {
      logGenerationPipelineEvent('info', 'backend.preview.ensure.already_ready', {
        projectId: project.id,
        revisionId: project.headRevisionId,
      });
      return { httpStatus: 200, data: { preview: toSummaryOrNull(session), queued: false } };
    }

    // Step 4: queue the job. Unlike the heartbeat, ensure must fail loudly: the user asked
    // for a preview and nothing else will retry for them.
    try {
      await this.enqueueEnsureJobForHead({
        project,
        userId: input.userId,
        reason: 'user_opened_project',
      });
    } catch (error) {
      logGenerationPipelineEvent('error', 'backend.preview.ensure.enqueue_failed', {
        projectId: project.id,
        error: errorMessageOf(error),
      });
      throw new ServiceUnavailableError(PREVIEW_QUEUE_UNAVAILABLE_MESSAGE);
    }

    // Step 5: enqueued or duplicate, the preview is on its way.
    return { httpStatus: 202, data: { preview: toSummaryOrNull(session), queued: true } };
  }

  async recordProjectPreviewHeartbeat(
    input: PreviewRequest
  ): Promise<PreviewHeartbeatResponseData> {
    // Step 1: owned project.
    const project = await this.dependencies.findOwnedProject(input);

    // Step 2: "I am still here" — one conditional UPDATE on the active session.
    const updatedSession = await this.dependencies.repository.recordPreviewHeartbeat({
      projectId: project.id,
      now: this.dependencies.clock.now(),
    });

    // Step 3: decide whether the preview needs resuming or reconciling with HEAD.
    const followUp = decideHeartbeatFollowUp({
      activeSession: updatedSession,
      headRevisionId: project.headRevisionId,
    });

    // Step 4: act on the decision.
    const action = await this.enqueueHeartbeatFollowUp(project, input.userId, followUp);

    // Step 5: answer with the recorded session and when to beat again.
    return {
      preview: toSummaryOrNull(updatedSession),
      action,
      nextHeartbeatInMs: this.dependencies.configuration.heartbeatIntervalMs,
    };
  }

  async stopProjectPreview(input: PreviewRequest): Promise<StopPreviewResponseData> {
    // Step 1: owned project.
    const project = await this.dependencies.findOwnedProject(input);

    // Step 2: queue the stop; a failing queue is a 503 the user can retry.
    const epochSeconds = Math.floor(this.dependencies.clock.now().getTime() / 1000);
    try {
      await this.dependencies.previewJobQueue.enqueueJob({
        jobId: `preview-stop:${project.id}:${epochSeconds}`,
        payload: {
          kind: 'preview.stop',
          projectId: project.id,
          userId: input.userId,
          reason: 'user_requested',
        },
      });
    } catch (error) {
      logGenerationPipelineEvent('error', 'backend.preview.stop.enqueue_failed', {
        projectId: project.id,
        error: errorMessageOf(error),
      });
      throw new ServiceUnavailableError(PREVIEW_QUEUE_UNAVAILABLE_MESSAGE);
    }

    // Step 3: log and answer.
    logGenerationPipelineEvent('info', 'backend.preview.stop.enqueued', { projectId: project.id });
    return { queued: true };
  }

  /** Returns the action to report; a failed enqueue reports `none` (R9). */
  private async enqueueHeartbeatFollowUp(
    project: OwnedProject,
    userId: string,
    followUp: HeartbeatFollowUp
  ): Promise<PreviewHeartbeatAction> {
    if (!followUp.shouldEnqueueEnsure || project.headRevisionId === null) return followUp.action;

    // The heartbeat swallows the error: presence is already recorded and the next beat
    // (one interval later) retries the same deduplicated job.
    try {
      const result = await this.enqueueEnsureJobForHead({
        project: { ...project, headRevisionId: project.headRevisionId },
        userId,
        reason: 'heartbeat_resume',
      });
      logGenerationPipelineEvent('info', 'backend.preview.heartbeat.follow_up_enqueued', {
        projectId: project.id,
        action: followUp.action,
        status: result.status,
      });
      return followUp.action;
    } catch (error) {
      logGenerationPipelineEvent('warn', 'backend.preview.heartbeat.enqueue_failed', {
        projectId: project.id,
        error: errorMessageOf(error),
      });
      return 'none';
    }
  }

  /** One job id per (project, HEAD), so page-open, heartbeat and worker ensures collapse. */
  private async enqueueEnsureJobForHead(input: {
    project: ProjectWithHead;
    userId: string;
    reason: PreviewEnsureReason;
  }): Promise<EnqueueJobResult> {
    const { project, userId, reason } = input;
    const result = await this.dependencies.previewJobQueue.enqueueJob({
      jobId: buildPreviewEnsureJobId(project.id, project.headRevisionId),
      deduplicateForSeconds: PREVIEW_ENSURE_DEDUPLICATE_SECONDS,
      payload: {
        kind: 'preview.ensure',
        projectId: project.id,
        userId,
        revisionId: project.headRevisionId,
        triggeredByTurnId: null,
        reason,
      },
    });
    logGenerationPipelineEvent('info', 'backend.preview.ensure.enqueued', {
      projectId: project.id,
      revisionId: project.headRevisionId,
      status: result.status,
    });
    return result;
  }
}

export const projectPreviewService = new ProjectPreviewService({
  repository: projectPreviewRepository,
  previewJobQueue,
  findOwnedProject: requireProjectOwnedByUser,
  clock: systemClock,
  configuration: { heartbeatIntervalMs: env.previewHeartbeatIntervalMs },
});
