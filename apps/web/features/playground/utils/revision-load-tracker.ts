// Decides which revision_committed events load files and which responses may
// be shown. A replayed stream sends every past revision in a burst, and
// responses can resolve in any order, so only the newest revision wins.
export interface RevisionLoadTracker {
  request: (revisionNumber: number) => boolean;
  shouldApply: (revisionNumber: number) => boolean;
  markApplied: (revisionNumber: number) => void;
  appliedRevisionNumber: () => number | null;
  cancel: () => void;
}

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
