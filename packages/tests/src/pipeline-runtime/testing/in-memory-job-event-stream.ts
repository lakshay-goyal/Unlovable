import type {
  JobEventStreamReader,
  JobEventStreamWriter,
  PublishedStreamEvent,
  StoredStreamEvent,
} from '@repo/types/pipeline-runtime/job-queue-types';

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

  async readEventsAfter<TEvent>(input: {
    streamKey: string;
    afterStreamId: string;
    maxCount: number;
  }): Promise<StoredStreamEvent<TEvent>[]> {
    const after = streamIdNumber(input.afterStreamId);
    return this.eventsForStream<TEvent>(input.streamKey)
      .filter((entry) => streamIdNumber(entry.streamId) > after)
      .slice(0, input.maxCount);
  }

  async subscribeToChannel<TEvent>(input: {
    channel: string;
    onMessage(message: PublishedStreamEvent<TEvent>): void;
  }): Promise<() => Promise<void>> {
    const subscriber = input as Subscriber;
    this.subscribers.push(subscriber);
    return async () => {
      const index = this.subscribers.indexOf(subscriber);
      if (index >= 0) this.subscribers.splice(index, 1);
    };
  }
}
