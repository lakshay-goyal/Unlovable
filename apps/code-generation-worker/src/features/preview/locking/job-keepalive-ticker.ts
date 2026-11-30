/**
 * A repeating timer for job keep-alive work (lease, lock, sandbox timeout). Tests inject a
 * hand-fired timer; production uses `createIntervalRepeatingTimer`.
 */
/**
 * A repeating timer for job keep-alive work (lease, lock, sandbox timeout). Tests inject a
 * hand-fired timer; production uses `createIntervalRepeatingTimer`.
 */
import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';

import type { RepeatingTimer } from '@repo/shared-types/code-generation-worker/features/preview/locking/job-keepalive-ticker';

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
      logGenerationPipelineEvent('warn', 'codegen.preview.keepalive.tick_failed', {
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
