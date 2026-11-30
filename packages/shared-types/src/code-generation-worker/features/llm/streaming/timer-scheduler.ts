// Timers for the LLM client come through this interface so tests can fire them by hand.
export type TimerHandle = { readonly id: number };

export interface TimerScheduler {
  setTimer(callback: () => void, delayMs: number): TimerHandle;
  clearTimer(handle: TimerHandle): void;
}
