import type {
  PublishedStreamEvent,
  StreamEventParser,
} from '../../../durable-job-runtime/queue/job-queue-types';

export type ChannelMessageListener = (message: PublishedStreamEvent<{ type: string }>) => void;

export type ChannelEntry = {
  subscribed: Promise<unknown> | null;
  listenersByStreamKey: Map<string, Set<ChannelMessageListener>>;
};

export interface RedisChannelFanoutContract {
  addListener(input: {
    channel: string;
    streamKey: string;
    /** Validates each live message; the channel's first listener's parser is the one used. */
    parseEvent: StreamEventParser<{ type: string }>;
    listener: ChannelMessageListener;
  }): Promise<() => void>;
}
