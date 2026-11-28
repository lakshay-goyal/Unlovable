export type RepeatingTimer = {
  start(task: () => Promise<void>, intervalMs: number): void;
  stop(): void;
};
