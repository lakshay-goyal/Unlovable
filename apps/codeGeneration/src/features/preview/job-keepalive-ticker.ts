/**
 * A repeating timer for job keep-alive work (lease, lock, sandbox timeout). Tests inject a
 * hand-fired timer; production uses `createIntervalRepeatingTimer`.
 */
import { logPlanProcess } from '@repo/config/plans';

export type RepeatingTimer = {
  start(task: () => Promise<void>, intervalMs: number): void;
  stop(): void;
};

/** Real `setInterval`; a tick is skipped while the previous task still runs, and a failing task never stops the timer. */
export function createIntervalRepeatingTimer(): RepeatingTimer {
  let interval: ReturnType<typeof setInterval> | null = null;
  let isTaskRunning = false;

  async function runTaskOnce(task: () => Promise<void>): Promise<void> {
    if (isTaskRunning) return;
    isTaskRunning = true;
    try {
      await task();
    } catch (error) {
      // The next tick retries the same keep-alive work, so continuing is safe.
      logPlanProcess('warn', 'codegen.preview.keepalive.tick_failed', {
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      isTaskRunning = false;
    }
  }

  return {
    start(task, intervalMs) {
      if (interval) clearInterval(interval);
      interval = setInterval(() => {
        void runTaskOnce(task);
      }, intervalMs);
    },
    stop() {
      if (interval) clearInterval(interval);
      interval = null;
    },
  };
}
