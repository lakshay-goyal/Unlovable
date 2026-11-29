import type { IntervalScheduler } from '@repo/shared-types/code-generation-events-gateway/maintenance/schedule-maintenance-task';

const globalScheduler: IntervalScheduler = {
  setInterval: (callback, milliseconds) => setInterval(callback, milliseconds),
  clearInterval: (handle) => clearInterval(handle),
};

export function scheduleRecurringMaintenanceTask(input: {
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
