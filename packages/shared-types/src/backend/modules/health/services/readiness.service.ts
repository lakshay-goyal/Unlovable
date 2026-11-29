export type DependencyHealth = 'ok' | 'down';

export type ReadinessReport = {
  database: DependencyHealth;
  redis: DependencyHealth;
};

/** A dependency check. The signal aborts when the timer wins, so the check can release what it holds. */
export type DependencyCheck = (signal: AbortSignal) => Promise<void>;
