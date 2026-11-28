// Built by spec 15 of feature 001-architecture-revamp. Until then the plan worker runs today's
// BLPOP loop, so the legacy flow keeps working.
import { startWorker } from './runtime';

export async function startPlanJobConsumer(): Promise<void> {
  // The legacy loop never ends; start it without awaiting so callers are not blocked.
  void startWorker();
}

export async function stopPlanJobConsumer(): Promise<void> {}
