import { createRedisJsonClient } from '@repo/service-integrations/redis';

import { REDIS_URL } from '../plan-generation-config';

/** Create a fresh Redis JSON client bound to the configured URL. */
export function createRedisClient() {
  return createRedisJsonClient(REDIS_URL);
}

export type RedisClient = ReturnType<typeof createRedisClient>;
