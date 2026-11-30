import type {
  JobEventStreamReader,
  JobEventStreamWriter,
  PublishedStreamEvent,
  StoredStreamEvent,
  StreamEventParser,
} from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

type Subscriber = { channel: string; onMessage(message: PublishedStreamEvent<unknown>): void };

function streamIdNumber(streamId: string): number {
  return Number(streamId.split('-')[0] ?? 0);
}

/** Event stream writer + reader backed by arrays. Ids are "1-0", "2-0", … across all streams. */
export class InMemoryJobEventStream implements JobEventStreamWriter, JobEventStreamReader {
  readonly publishedMessages: Array<{ channel: string; message: PublishedStreamEvent<unknown> }> =
    [];
  readonly expiredStreams = new Map<string, number>();
  private readonly streams = new Map<string, StoredStreamEvent<unknown>[]>();
  private readonly subscribers: Subscriber[] = [];
  private nextId = 1;
  private nextAppendError: Error | null = null;

  failNextAppendWith(error: Error): void {
    this.nextAppendError = error;
  }

  eventsForStream<TEvent = unknown>(streamKey: string): StoredStreamEvent<TEvent>[] {
    return [...(this.streams.get(streamKey) ?? [])] as StoredStreamEvent<TEvent>[];
  }

  async appendEvent<TEvent extends { type: string }>(input: {
    streamKey: string;
    pubSubChannel: string;
    event: TEvent;
  }): Promise<string> {
    if (this.nextAppendError) {
      const error = this.nextAppendError;
      this.nextAppendError = null;
      throw error;
    }
    const streamId = `${this.nextId}-0`;
    this.nextId += 1;
    const stream = this.streams.get(input.streamKey) ?? [];
    stream.push({ streamId, event: input.event });
    this.streams.set(input.streamKey, stream);

    const message = { ...input.event, streamId, streamKey: input.streamKey };
    this.publishedMessages.push({ channel: input.pubSubChannel, message });
    for (const subscriber of this.subscribers) {
      if (subscriber.channel === input.pubSubChannel) subscriber.onMessage(message);
    }
    return streamId;
  }

  async expireStreamLater(input: { streamKey: string; afterSeconds: number }): Promise<void> {
    this.expiredStreams.set(input.streamKey, input.afterSeconds);
  }

  /** Like the real reader: an event that `parseEvent` rejects is skipped, never thrown. */
  async readEventsAfter<TEvent>(input: {
    streamKey: string;
    afterStreamId: string;
    maxCount: number;
    parseEvent?: StreamEventParser<TEvent>;
  }): Promise<StoredStreamEvent<TEvent>[]> {
    const after = streamIdNumber(input.afterStreamId);
    const page: StoredStreamEvent<TEvent>[] = [];
    for (const entry of this.eventsForStream<unknown>(input.streamKey)) {
      if (page.length >= input.maxCount) break;
      if (streamIdNumber(entry.streamId) <= after) continue;
      const event = parseOrNull(input.parseEvent, entry.event);
      if (event !== null) page.push({ streamId: entry.streamId, event: event.value });
    }
    return page;
  }

  /** Like the real reader: a message that `parseEvent` rejects is skipped, never delivered. */
  async subscribeToChannel<TEvent>(input: {
    channel: string;
    parseEvent?: StreamEventParser<TEvent>;
    onMessage(message: PublishedStreamEvent<TEvent>): void;
  }): Promise<() => Promise<void>> {
    const subscriber: Subscriber = {
      channel: input.channel,
      onMessage: (message) => {
        const event = parseOrNull(input.parseEvent, message);
        if (event === null) return;
        input.onMessage({
          ...event.value,
          streamId: message.streamId,
          streamKey: message.streamKey,
        });
      },
    };
    this.subscribers.push(subscriber);
    return async () => {
      const index = this.subscribers.indexOf(subscriber);
      if (index >= 0) this.subscribers.splice(index, 1);
    };
  }
}

/** `{ value }` when there is no parser or it accepts `raw`; null when it throws. */
function parseOrNull<TEvent>(
  parseEvent: StreamEventParser<TEvent> | undefined,
  raw: unknown
): { value: TEvent } | null {
  if (!parseEvent) return { value: raw as TEvent };
  try {
    return { value: parseEvent(raw) };
  } catch {
    return null;
  }
}
