/**
 * Queue and channel names for Redis messaging
 */

// Plan-related queues and channels
export const PLAN_REQUEST_QUEUE = 'plans:requests';
export const PLAN_WORKER_QUEUE = 'plans:workers';
export const PLAN_EVENTS_CHANNEL = 'plans:events';

// Codegen-related queues and channels
export const CODEGEN_REQUEST_QUEUE = 'codegen:requests';
export const CODEGEN_WORKER_QUEUE = 'codegen:workers';
export const CODEGEN_RESTORE_QUEUE = 'codegen:restore';
export const CODEGEN_EVENTS_CHANNEL = 'codegen:events';

// Durable job streams, consumer groups and project events (feature 001-architecture-revamp).
export const PLAN_JOBS_STREAM = 'stream:jobs:plan';
export const CODEGEN_JOBS_STREAM = 'stream:jobs:codegen';
export const PREVIEW_JOBS_STREAM = 'stream:jobs:preview';
export const PLAN_WORKERS_GROUP = 'plan-workers';
export const CODEGEN_WORKERS_GROUP = 'codegen-workers';
export const PREVIEW_WORKERS_GROUP = 'preview-workers';
const DEAD_LETTER_STREAM_SUFFIX = ':dead';
export const PROJECT_EVENTS_CHANNEL = 'project:events';
export const EVENT_STREAM_MAX_LENGTH = 5_000;

export function buildDeadLetterStreamKey(jobStreamKey: string): string {
  return `${jobStreamKey}${DEAD_LETTER_STREAM_SUFFIX}`;
}
export function buildProjectEventStreamKey(projectId: string): string {
  return `stream:events:project:${projectId}`;
}
export function buildCodegenEventStreamKey(codeGenerationId: string): string {
  return `stream:events:codegen:${codeGenerationId}`;
}
export function buildJobDeduplicationKey(jobStreamKey: string, jobId: string): string {
  return `dedupe:${jobStreamKey}:${jobId}`;
}
export function buildPreviewLockKey(projectId: string): string {
  return `lock:preview:${projectId}`;
}
export function buildRateLimitKey(
  ruleName: string,
  subject: string,
  windowStartSeconds: number
): string {
  return `ratelimit:${ruleName}:${subject}:${windowStartSeconds}`;
}
export function buildPreviewEnsureJobId(projectId: string, revisionId: string | null): string {
  return `preview-ensure:${projectId}:${revisionId ?? 'warm'}`;
}
/** A second ensure for HEAD, queued by the job that showed `shownRevisionId` (null = warm). */
export function buildPreviewEnsureFollowUpJobId(
  projectId: string,
  headRevisionId: string,
  shownRevisionId: string | null
): string {
  return `preview-ensure:${projectId}:${headRevisionId}:after:${shownRevisionId ?? 'warm'}`;
}
/** Stops the sandbox warmed for a create turn that failed; one per turn. */
export function buildPreviewStopAfterFailedCreateJobId(projectId: string, turnId: string): string {
  return `preview-stop:${projectId}:create-failed:${turnId}`;
}
