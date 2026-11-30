import type { StaleCodegenRowsRepository } from './stale-codegen-rows.repository';
import type { PipelineLogger } from '../../durable-job-runtime/index';
import type { JobEventStreamWriter } from '../../durable-job-runtime/queue/job-queue-types';

/** The one method of `RedisJsonClient` the drain needs (BLPOP + JSON.parse). */
export type LegacyListReader = {
  blockingPopJson<TValue>(queue: string, timeoutSeconds?: number): Promise<TValue | null>;
};

export type DrainCodegenInput = {
  listReader: LegacyListReader;
  repository: StaleCodegenRowsRepository;
  eventWriter: JobEventStreamWriter;
  log: PipelineLogger;
};

export type CodegenDrainResult = {
  failedRows: number;
  droppedRestores: number;
  /**
   * Items the drain could not handle: corrupt JSON, no `codeGenerationId`, or an
   * error while failing the row (for example Postgres down). Each one has an
   * `item_failed` log line with its queue and, when known, its codeGenerationId.
   */
  unreadable: number;
};

/** What happened to one popped item; `empty` means the list is drained. */
export type PopOutcome =
  | { kind: 'empty' }
  | { kind: 'item'; item: unknown }
  | { kind: 'corrupt' }
  | {
      kind: 'reader_broken';
    };
