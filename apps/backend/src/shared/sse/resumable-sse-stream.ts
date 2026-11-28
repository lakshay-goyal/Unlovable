// Built by spec 10 of feature 001-architecture-revamp.
import { NotImplementedYetError } from '@repo/types';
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
  logContext: Record<string, string>;
};

export async function streamResumableEventsToResponse<TEvent extends { type: string }>(
  _options: ResumableSseStreamOptions<TEvent>
): Promise<void> {
  throw new NotImplementedYetError('streamResumableEventsToResponse', 'spec 10');
}
