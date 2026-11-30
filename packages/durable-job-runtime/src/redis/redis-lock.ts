// A Redis lock that only its owner can release or extend.
//
// Workers take a lock before touching a shared resource (for example one project's sandbox) so
// two of them never work on it at once. Every lock has a TTL, so a crashed owner cannot block the
// resource forever. Built by spec 01.
// A Redis lock that only its owner can release or extend.
//
// Workers take a lock before touching a shared resource (for example one project's sandbox) so
// two of them never work on it at once. Every lock has a TTL, so a crashed owner cannot block the
// resource forever. Built by spec 01.
// A Redis lock that only its owner can release or extend.
//
// Workers take a lock before touching a shared resource (for example one project's sandbox) so
// two of them never work on it at once. Every lock has a TTL, so a crashed owner cannot block the
// resource forever. Built by spec 01.
// A Redis lock that only its owner can release or extend.
//
// Workers take a lock before touching a shared resource (for example one project's sandbox) so
// two of them never work on it at once. Every lock has a TTL, so a crashed owner cannot block the
// resource forever. Built by spec 01.
import { randomUUID } from 'node:crypto';

import { logPipelineRuntime } from '../runtime/pipeline-runtime-logger';

import { createRedisCommandClient } from './redis-command-client';

import type {
  RedisCommandClient,
  RedisLockHandle,
  RedisLockProvider,
} from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

// Redis runs a Lua script in one step: no other client can change the key between the "is this
// still my token?" check and the delete/extend. Doing GET then DEL from here would leave a gap
// in which the lock could expire and be taken by someone else, and we would delete their lock.
const RELEASE_LOCK_ONLY_IF_OWNER_SCRIPT =
  "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";
const EXTEND_LOCK_ONLY_IF_OWNER_SCRIPT =
  "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('pexpire', KEYS[1], ARGV[2]) else return 0 end";

export class RedisCommandLockProvider implements RedisLockProvider {
  private readonly commandClient: RedisCommandClient;

  constructor(
    private readonly options: {
      redisUrl: string;
      createCommandClient?: () => RedisCommandClient;
    }
  ) {
    this.commandClient =
      options.createCommandClient?.() ?? createRedisCommandClient(options.redisUrl);
  }

  async acquireLock(input: { lockKey: string; ttlMs: number }): Promise<RedisLockHandle | null> {
    const token = randomUUID();

    // Store our token in the lock key, but only if nobody holds it (NX), for ttlMs (PX).
    const reply = await this.commandClient.send('SET', [
      input.lockKey,
      token,
      'NX',
      'PX',
      String(input.ttlMs),
    ]);
    if (reply === null) return null;

    return {
      lockKey: input.lockKey,
      token,
      extend: async (ttlMs: number): Promise<boolean> =>
        this.extendLockIfStillOwner(input.lockKey, token, ttlMs),
      release: async (): Promise<void> => this.releaseLockIfStillOwner(input.lockKey, token),
    };
  }

  private async releaseLockIfStillOwner(lockKey: string, token: string): Promise<void> {
    // Delete the lock key only if it still holds our token.
    const result = await this.commandClient.send('EVAL', [
      RELEASE_LOCK_ONLY_IF_OWNER_SCRIPT,
      '1',
      lockKey,
      token,
    ]);
    if (Number(result) === 0) {
      // Our lock expired and maybe someone else holds it now; their lock stays untouched.
      logPipelineRuntime('warn', 'lock.release.not_owner', { lockKey });
    }
  }

  private async extendLockIfStillOwner(
    lockKey: string,
    token: string,
    ttlMs: number
  ): Promise<boolean> {
    // Give the lock key a new TTL only if it still holds our token.
    const result = await this.commandClient.send('EVAL', [
      EXTEND_LOCK_ONLY_IF_OWNER_SCRIPT,
      '1',
      lockKey,
      token,
      String(ttlMs),
    ]);
    return Number(result) === 1;
  }
}
