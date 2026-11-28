// Built by spec 01 of feature 001-architecture-revamp. Factories return placeholders so
// modules that build a writer at import time still load.
import { NotImplementedYetError } from '@repo/types';

import type {
  JobEventStreamReader,
  JobEventStreamWriter,
  RedisCommandClient,
} from './job-queue-types';

export function createJobEventStreamWriter(
  _redisUrl: string,
  _createCommandClient?: () => RedisCommandClient
): JobEventStreamWriter {
  return {
    appendEvent: async () => {
      throw new NotImplementedYetError('JobEventStreamWriter.appendEvent', 'spec 01');
    },
    expireStreamLater: async () => {
      throw new NotImplementedYetError('JobEventStreamWriter.expireStreamLater', 'spec 01');
    },
  };
}

export function createJobEventStreamReader(
  _redisUrl: string,
  _createCommandClient?: () => RedisCommandClient
): JobEventStreamReader {
  return {
    readEventsAfter: async () => {
      throw new NotImplementedYetError('JobEventStreamReader.readEventsAfter', 'spec 01');
    },
    subscribeToChannel: async () => {
      throw new NotImplementedYetError('JobEventStreamReader.subscribeToChannel', 'spec 01');
    },
  };
}
