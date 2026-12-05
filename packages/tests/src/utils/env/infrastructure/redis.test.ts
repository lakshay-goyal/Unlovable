import { describe, expect, test } from 'bun:test';

import {
  REDIS_BLOCKING_POP_GUARD_MS,
  REDIS_CONNECTION_TIMEOUT_MS,
  REDIS_OPERATION_TIMEOUT_MS,
} from '@repo/utils/constants';
import { readRedisConfiguration } from '@repo/utils/env/infrastructure/redis';

describe('readRedisConfiguration', () => {
  test('uses the default timeouts when the timeout variables are blank instead of timing out at 0 ms', () => {
    const configuration = readRedisConfiguration({
      REDIS_CONNECTION_TIMEOUT_MS: '',
      REDIS_OPERATION_TIMEOUT_MS: '   ',
      REDIS_BLOCKING_POP_GUARD_MS: '',
    });

    expect(configuration.connectionTimeoutMs).toBe(REDIS_CONNECTION_TIMEOUT_MS);
    expect(configuration.operationTimeoutMs).toBe(REDIS_OPERATION_TIMEOUT_MS);
    expect(configuration.blockingPopGuardMs).toBe(REDIS_BLOCKING_POP_GUARD_MS);
  });

  test('uses the default timeouts when the timeout variables are unset', () => {
    const configuration = readRedisConfiguration({});

    expect(configuration.connectionTimeoutMs).toBe(REDIS_CONNECTION_TIMEOUT_MS);
    expect(configuration.operationTimeoutMs).toBe(REDIS_OPERATION_TIMEOUT_MS);
    expect(configuration.blockingPopGuardMs).toBe(REDIS_BLOCKING_POP_GUARD_MS);
  });

  test('reads explicit timeout values', () => {
    const configuration = readRedisConfiguration({
      REDIS_CONNECTION_TIMEOUT_MS: '1500',
      REDIS_OPERATION_TIMEOUT_MS: '4000',
      REDIS_BLOCKING_POP_GUARD_MS: '250',
    });

    expect(configuration.connectionTimeoutMs).toBe(1500);
    expect(configuration.operationTimeoutMs).toBe(4000);
    expect(configuration.blockingPopGuardMs).toBe(250);
  });
});
