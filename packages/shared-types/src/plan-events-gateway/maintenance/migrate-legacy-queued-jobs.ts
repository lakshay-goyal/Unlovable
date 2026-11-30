import type { PipelineLogger } from '../../durable-job-runtime/index';
import type { JobQueueProducer } from '../../durable-job-runtime/queue/job-queue-types';
import type { PlanGenerateJobPayload } from '../../projects';

/** The one method of `RedisJsonClient` the drain needs (BLPOP + JSON.parse). */
export type LegacyListReader = {
  blockingPopJson<TValue>(queue: string, timeoutSeconds?: number): Promise<TValue | null>;
};

export type DrainPlanInput = {
  listReader: LegacyListReader;
  planJobQueue: JobQueueProducer<PlanGenerateJobPayload>;
  log: PipelineLogger;
};

export type PlanDrainResult = { requeued: number; failed: number };

/** What happened to one pop; `empty` means the list is drained. */
export type PopOutcome =
  | { kind: 'empty' }
  | { kind: 'item'; item: unknown }
  | { kind: 'corrupt' }
  | { kind: 'reader_broken' };

/** A legacy list item as the old backend wrote it; every field is checked before use. */
export type LegacyPlanItem = Record<string, unknown>;
