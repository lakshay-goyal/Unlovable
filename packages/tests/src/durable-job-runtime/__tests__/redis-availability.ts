// Shared by the tests that need a real Redis: they skip when it is not reachable.
// Shared by the tests that need a real Redis: they skip when it is not reachable.
// Shared by the tests that need a real Redis: they skip when it is not reachable.
// Shared by the tests that need a real Redis: they skip when it is not reachable.
import { RedisClient } from 'bun';

import { testRedisUrl } from './config';

export { testRedisUrl };

const REACHABILITY_TIMEOUT_MS = 500;

/**
 * True when Redis accepts a connection and answers `PING` within 500 ms.
 * Never leaves a reconnecting socket behind: auto-reconnect is off and the client is always closed.
 */
export async function isRedisReachable(url: string = testRedisUrl): Promise<boolean> {
  const client = new RedisClient(url, {
    connectionTimeout: REACHABILITY_TIMEOUT_MS,
    autoReconnect: false,
    enableOfflineQueue: false,
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), REACHABILITY_TIMEOUT_MS);
  });
  // The offline queue is off, so a command sent before the socket is open fails at once:
  // connect first, then ping.
  const ping = client
    .connect()
    .then(() => client.send('PING', []))
    .then((reply) => reply === 'PONG')
    .catch(() => false);
  try {
    return await Promise.race([ping, timeout]);
  } finally {
    clearTimeout(timer);
    try {
      client.close();
    } catch {
      // Already closed.
    }
  }
}
