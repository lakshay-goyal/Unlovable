/**
 * Runs one async pass on a fixed interval, for the reaper and the dead-letter monitor.
 *
 * Why a helper instead of a bare setInterval: a pass that takes longer than the
 * interval must never overlap with the next one (the next tick is skipped), a
 * failing pass must be reported and not stop the loop, and shutdown must wait
 * for the pass that is still running. Called by `start-maintenance.ts`.
 */

export type IntervalScheduler = {
  setInterval(callback: () => void, milliseconds: number): ReturnType<typeof setInterval>;
  clearInterval(handle: ReturnType<typeof setInterval>): void;
};
