import { redisJsonClient } from '@repo/config/redis';

import { REDIS_URL } from '../config';

/** Create a fresh Redis JSON client bound to the configured URL. */
export function createRedisClient() {
  return redisJsonClient(REDIS_URL);
}

export type RedisClient = ReturnType<typeof createRedisClient>;
