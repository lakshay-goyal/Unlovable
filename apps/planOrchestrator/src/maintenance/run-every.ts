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

const globalScheduler: IntervalScheduler = {
  setInterval: (callback, milliseconds) => setInterval(callback, milliseconds),
  clearInterval: (handle) => clearInterval(handle),
};

export function runEvery(input: {
  intervalMs: number;
  runOnce(): Promise<void>;
  onError(error: unknown): void;
  /** Tests pass a manual scheduler; production leaves it out (the global timers). */
  scheduler?: IntervalScheduler;
}): { stop(): Promise<void> } {
  const scheduler = input.scheduler ?? globalScheduler;
  let runningPass: Promise<void> | null = null;

  async function runPassAndReportErrors(): Promise<void> {
    try {
      await input.runOnce();
    } catch (error) {
      input.onError(error);
    }
  }

  function onTick(): void {
    // Skip this tick while the previous pass is still running: never two passes at once.
    if (runningPass) return;
    runningPass = runPassAndReportErrors().finally(() => {
      runningPass = null;
    });
  }

  const handle = scheduler.setInterval(onTick, input.intervalMs);

  return {
    async stop() {
      scheduler.clearInterval(handle);
      if (runningPass) await runningPass;
    },
  };
}
