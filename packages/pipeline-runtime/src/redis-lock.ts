// Built by spec 01 of feature 001-architecture-revamp.
import { NotImplementedYetError } from '@repo/types';

import type { RedisCommandClient, RedisLockHandle, RedisLockProvider } from './job-queue-types';

export class RedisCommandLockProvider implements RedisLockProvider {
  constructor(
    private readonly options: {
      redisUrl: string;
      createCommandClient?: () => RedisCommandClient;
    }
  ) {}

  async acquireLock(_input: { lockKey: string; ttlMs: number }): Promise<RedisLockHandle | null> {
    throw new NotImplementedYetError('RedisCommandLockProvider.acquireLock', 'spec 01');
  }
}
