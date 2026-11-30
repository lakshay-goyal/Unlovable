import type { PipelineLogger } from '../index';

export type JobEnvelope<TPayload> = {
  jobId: string;
  attempt: number;
  enqueuedAt: string;
  availableAt: string;
  traceId: string;
  payload: TPayload;
};

export type EnqueueJobInput<TPayload> = {
  jobId: string;
  payload: TPayload;
  deduplicateForSeconds?: number;
  traceId?: string;
};

export type EnqueueJobResult = {
  status: 'enqueued' | 'duplicate';
  streamEntryId: string | null;
};

export interface JobQueueProducer<TPayload> {
  enqueueJob(input: EnqueueJobInput<TPayload>): Promise<EnqueueJobResult>;
}

export type JobHandlerContext = {
  jobId: string;
  workerName: string;
  attempt: number;
  extendLease(): Promise<void>;
};

export type JobConsumerOptions<TPayload> = {
  redisUrl: string;
  streamKey: string;
  groupName: string;
  workerNamePrefix: string;
  concurrency: number;
  maxAttempts: number;
  retryDelaysMs: readonly number[];
  leaseExtendIntervalMs: number;
  reclaimIdleAfterMs: number;
  blockTimeoutMs: number;
  parsePayload(raw: unknown): TPayload;
  handleJob(envelope: JobEnvelope<TPayload>, context: JobHandlerContext): Promise<void>;
  onJobDeadLettered(input: {
    envelope: JobEnvelope<TPayload> | null;
    rawEntry: string;
    errorMessage: string;
  }): Promise<void>;
  log: PipelineLogger;
  /** Tests pass a fake; production leaves it out (one real client per loop). */
  createCommandClient?: () => RedisCommandClient;
  /** Tests pass a FakeClock; production leaves it out (systemClock). */
  clock?: Clock;
  /** Tests pass an instant sleep; production leaves it out (real setTimeout). */
  sleep?: (milliseconds: number) => Promise<void>;
  /** Tests pass hand-fired timers; production leaves it out (real setInterval/clearInterval). */
  leaseTimers?: LeaseTimers;
};

/** The timer pair that keeps a running job's lease alive. */
export type LeaseTimers = {
  setInterval(callback: () => void, intervalMs: number): unknown;
  clearInterval(handle: unknown): void;
};

export type StoredStreamEvent<TEvent> = { streamId: string; event: TEvent };

/** Live pub/sub message. Readers strip streamId/streamKey before writing to a client, so live and replayed events look the same. */
export type PublishedStreamEvent<TEvent> = TEvent & {
  streamId: string;
  streamKey: string;
};

export interface JobEventStreamWriter {
  appendEvent<TEvent extends { type: string }>(input: {
    streamKey: string;
    pubSubChannel: string;
    event: TEvent;
  }): Promise<string>;
  expireStreamLater(input: { streamKey: string; afterSeconds: number }): Promise<void>;
}

/**
 * Validates one event read back from Redis and returns it typed; throws when it is malformed.
 * Readers catch the throw, log it and skip the event (e.g. `parsePlanStreamEvent` from
 * `@repo/validation-schemas`).
 */
export type StreamEventParser<TEvent> = (raw: unknown) => TEvent;

export interface JobEventStreamReader {
  readEventsAfter<TEvent>(input: {
    streamKey: string;
    afterStreamId: string;
    maxCount: number;
    parseEvent: StreamEventParser<TEvent>;
  }): Promise<StoredStreamEvent<TEvent>[]>;
  subscribeToChannel<TEvent>(input: {
    channel: string;
    parseEvent: StreamEventParser<TEvent>;
    onMessage(message: PublishedStreamEvent<TEvent>): void;
  }): Promise<() => Promise<void>>;
}

export type RedisLockHandle = {
  lockKey: string;
  token: string;
  extend(ttlMs: number): Promise<boolean>;
  release(): Promise<void>;
};

export interface RedisLockProvider {
  acquireLock(input: { lockKey: string; ttlMs: number }): Promise<RedisLockHandle | null>;
}

export type RedisCommandClient = {
  send(command: string, args: string[]): Promise<unknown>;
  close(): void;
};

export type Clock = { now(): Date };

export class PermanentJobFailure extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PermanentJobFailure';
  }
}
