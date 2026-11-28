// Built by spec 01 of feature 001-architecture-revamp.
import { NotImplementedYetError } from '@repo/types';

import type { RedisCommandClient } from './job-queue-types';

export function createRedisCommandClient(_redisUrl: string): RedisCommandClient {
  return {
    send: async () => {
      throw new NotImplementedYetError('RedisCommandClient.send', 'spec 01');
    },
    close: () => {
      throw new NotImplementedYetError('RedisCommandClient.close', 'spec 01');
    },
  };
}
