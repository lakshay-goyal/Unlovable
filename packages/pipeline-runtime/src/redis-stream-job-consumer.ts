// Built by spec 01 of feature 001-architecture-revamp.
import { NotImplementedYetError } from '@repo/types';

import type { JobConsumerOptions } from './job-queue-types';

export class RedisStreamJobConsumer<TPayload> {
  constructor(private readonly options: JobConsumerOptions<TPayload>) {}

  /** Resolves once the read loops are running. */
  async start(): Promise<void> {
    throw new NotImplementedYetError('RedisStreamJobConsumer.start', 'spec 01');
  }

  /** Stops reading and waits for in-flight jobs (up to 30 s). */
  async stop(): Promise<void> {
    throw new NotImplementedYetError('RedisStreamJobConsumer.stop', 'spec 01');
  }
}
