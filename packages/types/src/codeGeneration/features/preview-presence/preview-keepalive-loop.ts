import type { PreviewKeepAliveSweeperContract as PreviewKeepAliveSweeper } from './preview-keepalive-sweeper';

export type PreviewKeepAliveLoopDependencies = {
  sweeper: Pick<PreviewKeepAliveSweeper, 'runOneKeepAliveSweep'>;
  intervalMs: number;
  setIntervalFunction?: (task: () => void, ms: number) => unknown; // tests pass a manual timer
  clearIntervalFunction?: (handle: unknown) => void;
};
