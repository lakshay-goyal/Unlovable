import type { RedisChannelFanoutContract as RedisChannelFanout } from './redis-channel-fanout';
import type { PipelineLogger } from '../../../durable-job-runtime/index';
import type {
  JobEventStreamReader,
  PublishedStreamEvent,
  StreamEventParser,
} from '../../../durable-job-runtime/queue/job-queue-types';
import type { Request, Response } from 'express';

export type ResumableSseStreamOptions<TEvent> = {
  request: Request;
  response: Response;
  streamKey: string;
  pubSubChannel: string;
  /** From the Last-Event-ID header or ?lastEventId=. */
  lastEventId: string | null;
  /** Legacy rows written before streams existed. */
  eventsToSendWhenStreamIsEmpty: TEvent[];
  /** Validates every stored and live event read from Redis; malformed ones are logged and skipped. */
  parseEvent: StreamEventParser<TEvent>;
  logContext: Record<string, string>;
};

export type LiveMessage = PublishedStreamEvent<{ type: string }>;

export type StreamState = {
  mode: 'buffering' | 'live' | 'closed';
  buffer: LiveMessage[];
  lastSentStreamId: string;
  sentCount: number;
  removeListener: (() => void) | null;
  pingTimer: ReturnType<typeof setInterval> | null;
};

export type StreamerDependencies = {
  reader: JobEventStreamReader;
  fanout: RedisChannelFanout;
  log: PipelineLogger;
  setIntervalFunction?: typeof setInterval;
  clearIntervalFunction?: typeof clearInterval;
};
