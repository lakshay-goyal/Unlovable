import { LOCK_BUSY_MESSAGE_PREFIX } from '../preview-lock-messages';

export class PreviewLockBusyError extends Error {
  constructor(projectId: string) {
    super(`${LOCK_BUSY_MESSAGE_PREFIX}${projectId}. The job will retry shortly.`);
    this.name = 'PreviewLockBusyError';
  }
}
