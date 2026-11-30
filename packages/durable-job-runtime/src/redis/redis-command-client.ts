import { RedisClient } from 'bun';

import { REDIS_COMMAND_CONNECTION_TIMEOUT_MS } from '@repo/utils/constants/jobs/durable-job-runtime';

// A tiny wrapper around Bun's built-in `RedisClient` that only knows how to send a raw command.
//
// The job queue, consumer, event stream and lock all talk to Redis through this one shape
// (`send(command, args)`), so tests can hand them an in-memory fake instead. Built by spec 01.

// A tiny wrapper around Bun's built-in `RedisClient` that only knows how to send a raw command.
//
// The job queue, consumer, event stream and lock all talk to Redis through this one shape
// (`send(command, args)`), so tests can hand them an in-memory fake instead. Built by spec 01.
// A tiny wrapper around Bun's built-in `RedisClient` that only knows how to send a raw command.
//
// The job queue, consumer, event stream and lock all talk to Redis through this one shape
// (`send(command, args)`), so tests can hand them an in-memory fake instead. Built by spec 01.
// A tiny wrapper around Bun's built-in `RedisClient` that only knows how to send a raw command.
//
// The job queue, consumer, event stream and lock all talk to Redis through this one shape
// (`send(command, args)`), so tests can hand them an in-memory fake instead. Built by spec 01.
import type { RedisCommandClient } from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

/** How long the first connection attempt may take before Bun gives up. */
export { REDIS_COMMAND_CONNECTION_TIMEOUT_MS } from '@repo/utils/constants/jobs/durable-job-runtime';

export function createRedisCommandClient(redisUrl: string): RedisCommandClient {
  // Building a Bun RedisClient does not open a socket; the first command does.
  const client = new RedisClient(redisUrl, {
    connectionTimeout: REDIS_COMMAND_CONNECTION_TIMEOUT_MS,
  });

  // Bun reconnects on the next command even after close(); a closed client must stay closed.
  let isClosed = false;

  return {
    send: async (command: string, args: string[]): Promise<unknown> => {
      if (isClosed) throw new Error('Redis command client is closed.');
      if (!client.connected) await client.connect();
      return client.send(command, args);
    },
    close: (): void => {
      isClosed = true;
      client.close();
    },
  };
}
