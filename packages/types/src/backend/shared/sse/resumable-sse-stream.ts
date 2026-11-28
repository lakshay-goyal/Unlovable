import type { Request, Response } from 'express';
import type { PublishedStreamEvent } from '../../../pipeline-runtime/job-queue-types';

export type ResumableSseStreamOptions<TEvent> = {
  request: Request;
  response: Response;
  streamKey: string;
  pubSubChannel: string;
  /** From the Last-Event-ID header or ?lastEventId=. */
  lastEventId: string | null;
  /** Legacy rows written before streams existed. */
  eventsToSendWhenStreamIsEmpty: TEvent[];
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
