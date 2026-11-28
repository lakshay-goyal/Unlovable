import type { PublishedStreamEvent } from '../../../pipeline-runtime/job-queue-types';

export type ChannelMessageListener = (message: PublishedStreamEvent<{ type: string }>) => void;

export type ChannelEntry = {
  subscribed: Promise<unknown> | null;
  listenersByStreamKey: Map<string, Set<ChannelMessageListener>>;
};
