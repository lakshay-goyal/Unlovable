import type { RevisionLoadTracker } from '@repo/shared-types/web/features/playground/utils/revision-load-tracker';

export function createRevisionLoadTracker(): RevisionLoadTracker {
  let highestRequested: number | null = null;
  let applied: number | null = null;
  let cancelled = false;

  return {
    request(revisionNumber) {
      if (cancelled) {
        return false;
      }

      if (highestRequested !== null && revisionNumber <= highestRequested) {
        return false;
      }

      highestRequested = revisionNumber;
      return true;
    },
    shouldApply(revisionNumber) {
      if (cancelled) {
        return false;
      }

      return revisionNumber === highestRequested;
    },
    markApplied(revisionNumber) {
      applied = revisionNumber;
    },
    appliedRevisionNumber() {
      return applied;
    },
    cancel() {
      cancelled = true;
    },
  };
}
