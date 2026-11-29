import type { RedisCommandClient, Clock } from './job-queue-types';

export type RedisStreamJobQueueOptions = {
  redisUrl: string;
  streamKey: string;
  defaultDeduplicateForSeconds: number;
  /** Tests pass a fake; production leaves it out. */
  createCommandClient?: () => RedisCommandClient;
  /** Tests pass a FakeClock; production leaves it out. */
  clock?: Clock;
};
