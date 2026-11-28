export type KeepAliveSweepResult = {
  sessionsChecked: number;
  extended: number;
  paused: number;
  stopped: number;
  failed: number;
};

export type StopReason = 'missing' | 'paused_too_long';
