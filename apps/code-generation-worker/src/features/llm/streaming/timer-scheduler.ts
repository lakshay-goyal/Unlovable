import type {
  TimerHandle,
  TimerScheduler,
} from '@repo/shared-types/code-generation-worker/features/llm/streaming/timer-scheduler';

const runningTimeoutsById = new Map<number, ReturnType<typeof setTimeout>>();
let nextRealTimerId = 1;

/** Wraps the global setTimeout / clearTimeout. */
export const realTimerScheduler: TimerScheduler = {
  setTimer(callback: () => void, delayMs: number): TimerHandle {
    const handle: TimerHandle = { id: nextRealTimerId };
    nextRealTimerId += 1;
    const timeout = setTimeout(() => {
      runningTimeoutsById.delete(handle.id);
      callback();
    }, delayMs);
    runningTimeoutsById.set(handle.id, timeout);
    return handle;
  },
  clearTimer(handle: TimerHandle): void {
    const timeout = runningTimeoutsById.get(handle.id);
    if (timeout === undefined) return;
    clearTimeout(timeout);
    runningTimeoutsById.delete(handle.id);
  },
};
