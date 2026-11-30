import { createJobEventStreamReader } from '@repo/durable-job-runtime';
import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { env } from '@repo/utils/config/backend';

import type {
  ChannelEntry,
  ChannelMessageListener,
  RedisChannelFanoutContract,
} from '@repo/shared-types/backend/shared/sse/redis-channel-fanout';
import type { PipelineLogger } from '@repo/shared-types/durable-job-runtime/index';
import type {
  JobEventStreamReader,
  PublishedStreamEvent,
  StreamEventParser,
} from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

function errorMessageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Shares one Redis pub/sub subscription per channel across every open SSE stream in this process
 * and hands each message only to the listeners of its stream key.
 */
export class RedisChannelFanout implements RedisChannelFanoutContract {
  private readonly reader: JobEventStreamReader;
  private readonly log: PipelineLogger;
  private readonly channels = new Map<string, ChannelEntry>();

  constructor(dependencies: { reader: JobEventStreamReader; log: PipelineLogger }) {
    this.reader = dependencies.reader;
    this.log = dependencies.log;
  }

  /** Adds a listener for one stream key; resolves with its remove function once subscribed. */
  async addListener(input: {
    channel: string;
    streamKey: string;
    /** Validates each live message; the channel's first listener's parser is the one used. */
    parseEvent: StreamEventParser<{ type: string }>;
    listener: ChannelMessageListener;
  }): Promise<() => void> {
    const entry = this.getOrCreateChannelEntry(input.channel);
    const listeners = entry.listenersByStreamKey.get(input.streamKey) ?? new Set();
    listeners.add(input.listener);
    entry.listenersByStreamKey.set(input.streamKey, listeners);

    const removeListener = () => this.removeListener(entry, input.streamKey, input.listener);

    try {
      // Step 1: the first listener of a channel opens the one shared subscription.
      entry.subscribed ??= this.subscribeToChannel(input.channel, input.parseEvent, entry);
      await entry.subscribed;
    } catch (error) {
      removeListener();
      throw error;
    }

    return removeListener;
  }

  private getOrCreateChannelEntry(channel: string): ChannelEntry {
    const existing = this.channels.get(channel);
    if (existing) {
      return existing;
    }

    const created: ChannelEntry = { subscribed: null, listenersByStreamKey: new Map() };
    this.channels.set(channel, created);
    return created;
  }

  private subscribeToChannel(
    channel: string,
    parseEvent: StreamEventParser<{ type: string }>,
    entry: ChannelEntry
  ): Promise<unknown> {
    return this.reader
      .subscribeToChannel<{ type: string }>({
        channel,
        // The reader logs and skips a message that fails this parser.
        parseEvent,
        onMessage: (message) => this.deliverMessage(channel, entry, message),
      })
      .catch((error: unknown) => {
        // A failed subscribe is forgotten so the next addListener tries again.
        entry.subscribed = null;
        this.log('error', 'backend.sse.fanout.subscribe.failed', {
          channel,
          error: errorMessageOf(error),
        });
        throw error;
      });
  }

  // Step 2: only the listeners of the message's stream key get it; one throwing never stops others.
  private deliverMessage(
    channel: string,
    entry: ChannelEntry,
    message: PublishedStreamEvent<{ type: string }>
  ): void {
    const listeners = entry.listenersByStreamKey.get(message.streamKey);
    if (!listeners) {
      return;
    }

    for (const listener of [...listeners]) {
      try {
        listener(message);
      } catch (error) {
        this.log('error', 'backend.sse.fanout.listener.failed', {
          channel,
          streamKey: message.streamKey,
          error: errorMessageOf(error),
        });
      }
    }
  }

  // Step 3: removing deletes this listener (never another tab's) and the empty set.
  private removeListener(
    entry: ChannelEntry,
    streamKey: string,
    listener: ChannelMessageListener
  ): void {
    const listeners = entry.listenersByStreamKey.get(streamKey);
    if (!listeners) {
      return;
    }

    listeners.delete(listener);
    if (listeners.size === 0) {
      entry.listenersByStreamKey.delete(streamKey);
    }
  }
}

export const redisChannelFanout = new RedisChannelFanout({
  reader: createJobEventStreamReader(env.redisUrl),
  log: logGenerationPipelineEvent,
});
