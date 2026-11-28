// Built by spec 01 of feature 001-architecture-revamp.
import { NotImplementedYetError } from '@repo/types';

import type {
  Clock,
  EnqueueJobInput,
  EnqueueJobResult,
  JobQueueProducer,
  RedisCommandClient,
} from './job-queue-types';

export type RedisStreamJobQueueOptions = {
  redisUrl: string;
  streamKey: string;
  defaultDeduplicateForSeconds: number;
  /** Tests pass a fake; production leaves it out. */
  createCommandClient?: () => RedisCommandClient;
  /** Tests pass a FakeClock; production leaves it out. */
  clock?: Clock;
};

export class RedisStreamJobQueue<TPayload> implements JobQueueProducer<TPayload> {
  constructor(private readonly options: RedisStreamJobQueueOptions) {}

  async enqueueJob(_input: EnqueueJobInput<TPayload>): Promise<EnqueueJobResult> {
    throw new NotImplementedYetError('RedisStreamJobQueue.enqueueJob', 'spec 01');
  }
}
