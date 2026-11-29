import { createRedisJsonClient } from '@repo/service-integrations/redis';
import { redisUrl } from '@repo/utils/config/code-generation-events-gateway';

export * from '@repo/utils/config/code-generation-events-gateway';

export const createRedisClient = () => createRedisJsonClient(redisUrl);
