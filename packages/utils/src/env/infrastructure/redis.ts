import {
  DEFAULT_REDIS_URL,
  REDIS_CONNECTION_TIMEOUT_MS,
  REDIS_OPERATION_TIMEOUT_MS,
  REDIS_BLOCKING_POP_GUARD_MS,
} from '@repo/utils/constants';
import { readNumberEnv } from '@repo/utils/env/numeric-env';

import type { Environment } from '@repo/utils/env/secrets/types';

export function readRedisConfiguration(environment: Environment = process.env) {
  return {
    url: environment.REDIS_URL ?? DEFAULT_REDIS_URL,
    connectionTimeoutMs: readNumberEnv(
      environment.REDIS_CONNECTION_TIMEOUT_MS,
      REDIS_CONNECTION_TIMEOUT_MS
    ),
    operationTimeoutMs: readNumberEnv(
      environment.REDIS_OPERATION_TIMEOUT_MS,
      REDIS_OPERATION_TIMEOUT_MS
    ),
    blockingPopGuardMs: readNumberEnv(
      environment.REDIS_BLOCKING_POP_GUARD_MS,
      REDIS_BLOCKING_POP_GUARD_MS
    ),
  };
}
