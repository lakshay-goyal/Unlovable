export type StartCodeGenerationEventsWebSocketServerOptions = {
  /** Latest dead-letter counts for `/health`; empty until the monitor has run. */
  getDeadLetterCounts?: () => Record<string, number>;
};
