// Built by spec 06 of feature 001-architecture-revamp. Until then the codegen role runs today's
// BLPOP worker (generation + restore queues), so the legacy flow keeps working.
export async function startCodegenJobConsumer(): Promise<void> {
  // Loaded on start so importing this module does not open the database or Redis.
  const { startWorker } = await import('./worker');
  // The legacy loop never ends; start it without awaiting so callers are not blocked.
  void startWorker();
}

export async function stopCodegenJobConsumer(): Promise<void> {}
