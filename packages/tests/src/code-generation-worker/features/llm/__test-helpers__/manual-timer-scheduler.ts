import type {
  TimerHandle,
  TimerScheduler,
} from '@repo/shared-types/code-generation-worker/features/llm/streaming/timer-scheduler';

type PendingTimer = {
  handle: TimerHandle;
  callback: () => void;
  dueAtElapsedMs: number;
};

/**
 * Timer scheduler that tests drive by hand. Time starts at 0 and only moves when the test
 * calls fireTimersDueAt(elapsedMs). A timer set while time is T with delay D is due at T + D.
 */
export class ManualTimerScheduler implements TimerScheduler {
  private currentElapsedMs = 0;
  private nextTimerId = 1;
  private pendingTimers: PendingTimer[] = [];

  setTimer(callback: () => void, delayMs: number): TimerHandle {
    const handle: TimerHandle = { id: this.nextTimerId };
    this.nextTimerId += 1;
    this.pendingTimers.push({ handle, callback, dueAtElapsedMs: this.currentElapsedMs + delayMs });
    return handle;
  }

  clearTimer(handle: TimerHandle): void {
    this.pendingTimers = this.pendingTimers.filter((timer) => timer.handle.id !== handle.id);
  }

  /** Moves time to elapsedMs and runs every timer due by then, earliest first. */
  fireTimersDueAt(elapsedMs: number): void {
    this.currentElapsedMs = elapsedMs;
    const dueTimers = this.pendingTimers
      .filter((timer) => timer.dueAtElapsedMs <= elapsedMs)
      .sort((first, second) => first.dueAtElapsedMs - second.dueAtElapsedMs);
    this.pendingTimers = this.pendingTimers.filter((timer) => timer.dueAtElapsedMs > elapsedMs);
    for (const timer of dueTimers) timer.callback();
  }

  fireAllPendingTimers(): void {
    const latestDueAt = Math.max(
      this.currentElapsedMs,
      ...this.pendingTimers.map((timer) => timer.dueAtElapsedMs)
    );
    this.fireTimersDueAt(latestDueAt);
  }

  pendingTimerCount(): number {
    return this.pendingTimers.length;
  }
}
