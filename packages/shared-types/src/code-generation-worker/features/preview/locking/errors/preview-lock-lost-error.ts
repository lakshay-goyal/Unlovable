import { LOCK_LOST_MESSAGE_PREFIX, LOCK_LOST_MESSAGE_SUFFIX } from '../preview-lock-messages';

export class PreviewLockLostError extends Error {
  constructor(projectId: string) {
    super(`${LOCK_LOST_MESSAGE_PREFIX}${projectId}${LOCK_LOST_MESSAGE_SUFFIX}`);
    this.name = 'PreviewLockLostError';
  }
}
