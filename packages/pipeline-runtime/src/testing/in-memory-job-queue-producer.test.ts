import { describe, expect, test } from 'bun:test';

import { InMemoryJobQueueProducer } from '@repo/pipeline-runtime/testing';

type SamplePayload = { kind: 'sample'; value: number };

describe('InMemoryJobQueueProducer', () => {
  // TP12 (R7)
  test('TP12 a second enqueue of the same job id is reported as a duplicate and not stored', async () => {
    const queue = new InMemoryJobQueueProducer<SamplePayload>();

    const first = await queue.enqueueJob({ jobId: 'job-1', payload: { kind: 'sample', value: 1 } });
    const second = await queue.enqueueJob({ jobId: 'job-1', payload: { kind: 'sample', value: 2 } });

    expect(first.status).toBe('enqueued');
    expect(first.streamEntryId).not.toBeNull();
    expect(second).toEqual({ status: 'duplicate', streamEntryId: null });
    expect(queue.enqueuedJobs.map((job) => job.payload.value)).toEqual([1]);
  });

  test('TP12 a job id can be enqueued again after forgetDeduplication', async () => {
    const queue = new InMemoryJobQueueProducer<SamplePayload>();

    await queue.enqueueJob({ jobId: 'job-1', payload: { kind: 'sample', value: 1 } });
    queue.forgetDeduplication('job-1');
    const again = await queue.enqueueJob({ jobId: 'job-1', payload: { kind: 'sample', value: 2 } });

    expect(again.status).toBe('enqueued');
    expect(queue.enqueuedJobs.map((job) => job.payload.value)).toEqual([1, 2]);
  });

  test('TP12 different job ids are all enqueued in order', async () => {
    const queue = new InMemoryJobQueueProducer<SamplePayload>();

    await queue.enqueueJob({ jobId: 'job-1', payload: { kind: 'sample', value: 1 } });
    await queue.enqueueJob({ jobId: 'job-2', payload: { kind: 'sample', value: 2 } });

    expect(queue.enqueuedJobs.map((job) => job.jobId)).toEqual(['job-1', 'job-2']);
  });
});
