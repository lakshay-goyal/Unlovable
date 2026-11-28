import type { Request } from 'express';
import type { ResumableSseStreamOptions } from '../../../shared/sse/resumable-sse-stream';

export type ProjectEventsControllerDependencies = {
  readUserId?: (request: Request) => Promise<string>;
  requireOwnedProject?: (input: { userId: string; projectId: string }) => Promise<unknown>;
  streamEvents?: <TEvent extends { type: string }>(
    options: ResumableSseStreamOptions<TEvent>
  ) => Promise<void>;
};
