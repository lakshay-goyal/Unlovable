// Review 01 regression (F3): a closed command client must not quietly reconnect.
// Review 01 regression (F3): a closed command client must not quietly reconnect.
// Review 01 regression (F3): a closed command client must not quietly reconnect.
// Review 01 regression (F3): a closed command client must not quietly reconnect.
import { describe, expect, test } from 'bun:test';

import { createRedisCommandClient } from '@repo/durable-job-runtime/src/redis/redis-command-client.ts';

describe('createRedisCommandClient after close() (review 01)', () => {
  // F3 · R12: after stop() closes the clients, a leftover timer must not reopen a socket.
  test('a command sent after close() is rejected without reconnecting', async () => {
    const client = createRedisCommandClient('redis://127.0.0.1:1');
    client.close();

    await expect(client.send('PING', [])).rejects.toThrow('Redis command client is closed.');
  });
});
