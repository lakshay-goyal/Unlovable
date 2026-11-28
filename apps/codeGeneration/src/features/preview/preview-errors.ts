/** Errors the preview processors throw so the job queue knows what to do next. */

const LOCK_BUSY_MESSAGE_PREFIX = 'Another worker is updating the preview for project ';
const LOCK_LOST_MESSAGE_PREFIX = 'The preview lock for project ';
const LOCK_LOST_MESSAGE_SUFFIX = ' expired while the job was running.';

/** Another worker holds the project preview lock; the queue retries the job with backoff. */
export class PreviewLockBusyError extends Error {
  constructor(projectId: string) {
    super(`${LOCK_BUSY_MESSAGE_PREFIX}${projectId}. The job will retry shortly.`);
    this.name = 'PreviewLockBusyError';
  }
}

/** Our lock expired mid-job and may belong to another worker now; we must not write a final status. */
export class PreviewLockLostError extends Error {
  constructor(projectId: string) {
    super(`${LOCK_LOST_MESSAGE_PREFIX}${projectId}${LOCK_LOST_MESSAGE_SUFFIX}`);
    this.name = 'PreviewLockLostError';
  }
}

/**
 * True when a dead-lettered job's last error was lock contention: another job owns the preview,
 * so the dead-letter handler must leave its session alone. The queue only keeps the message.
 */
export function isPreviewLockContentionMessage(errorMessage: string): boolean {
  return (
    errorMessage.includes(LOCK_BUSY_MESSAGE_PREFIX) ||
    (errorMessage.includes(LOCK_LOST_MESSAGE_PREFIX) &&
      errorMessage.includes(LOCK_LOST_MESSAGE_SUFFIX))
  );
}
