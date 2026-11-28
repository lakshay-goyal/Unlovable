import { describe, expect, test } from 'bun:test';

import { NotImplementedYetError } from '@repo/types';

import { RedisStreamJobQueue } from './index';

// Spec 01 owns this file and replaces these assertions when it implements the class.
describe('RedisStreamJobQueue before spec 01', () => {
  // TP15 (R7)
  test('TP15 enqueueing a job says it is built by spec 01', async () => {
    const queue = new RedisStreamJobQueue<{ kind: 'sample' }>({
      redisUrl: 'redis://localhost:6379',
      streamKey: 'stream:jobs:test',
      defaultDeduplicateForSeconds: 60,
    });

    let error: unknown = null;
    try {
      await queue.enqueueJob({ jobId: 'job-1', payload: { kind: 'sample' } });
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(NotImplementedYetError);
    expect((error as NotImplementedYetError).ownerSpec).toBe('spec 01');
  });
});
