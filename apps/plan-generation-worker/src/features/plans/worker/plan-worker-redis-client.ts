import { createRedisJsonClient } from '@repo/service-integrations/redis';
import { REDIS_URL } from '@repo/utils/config/plan-generation';

/** Create a fresh Redis JSON client bound to the configured URL. */
export function createRedisClient() {
  return createRedisJsonClient(REDIS_URL);
}
