import { randomUUID } from 'node:crypto';

import type {
  Clock,
  RedisLockHandle,
  RedisLockProvider,
} from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

type HeldLock = { token: string; expiresAtMs: number };

/** Lock provider with TTLs measured on the given clock; only the holder's token can extend or release. */
export class InMemoryRedisLockProvider implements RedisLockProvider {
  private readonly locks = new Map<string, HeldLock>();

  constructor(private readonly clock: Clock) {}

  async acquireLock(input: { lockKey: string; ttlMs: number }): Promise<RedisLockHandle | null> {
    const nowMs = this.clock.now().getTime();
    const held = this.locks.get(input.lockKey);
    if (held && held.expiresAtMs > nowMs) return null;

    const token = randomUUID();
    this.locks.set(input.lockKey, { token, expiresAtMs: nowMs + input.ttlMs });

    return {
      lockKey: input.lockKey,
      token,
      extend: async (ttlMs) => {
        const current = this.locks.get(input.lockKey);
        const now = this.clock.now().getTime();
        if (!current || current.token !== token || current.expiresAtMs <= now) return false;
        current.expiresAtMs = now + ttlMs;
        return true;
      },
      release: async () => {
        if (this.locks.get(input.lockKey)?.token === token) this.locks.delete(input.lockKey);
      },
    };
  }
}
