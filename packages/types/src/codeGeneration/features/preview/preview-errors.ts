export class PreviewLockBusyError extends Error {
  constructor(projectId: string) {
    super(`${LOCK_BUSY_MESSAGE_PREFIX}${projectId}. The job will retry shortly.`);
    this.name = 'PreviewLockBusyError';
  }
}

export class PreviewLockLostError extends Error {
  constructor(projectId: string) {
    super(`${LOCK_LOST_MESSAGE_PREFIX}${projectId}${LOCK_LOST_MESSAGE_SUFFIX}`);
    this.name = 'PreviewLockLostError';
  }
}

export const LOCK_BUSY_MESSAGE_PREFIX = 'Another worker is updating the preview for project ';

export const LOCK_LOST_MESSAGE_PREFIX = 'The preview lock for project ';

export const LOCK_LOST_MESSAGE_SUFFIX = ' expired while the job was running.';
