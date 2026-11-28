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
