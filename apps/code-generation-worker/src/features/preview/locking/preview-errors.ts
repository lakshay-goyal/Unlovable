import {
  LOCK_BUSY_MESSAGE_PREFIX,
  LOCK_LOST_MESSAGE_PREFIX,
  LOCK_LOST_MESSAGE_SUFFIX,
} from '@repo/shared-types/code-generation-worker/features/preview/locking/preview-errors';

export {
  PreviewLockBusyError,
  PreviewLockLostError,
} from '@repo/shared-types/code-generation-worker/features/preview/locking/preview-errors';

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
