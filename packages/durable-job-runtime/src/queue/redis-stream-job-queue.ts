import { randomUUID } from 'node:crypto';

import { JOB_STREAM_MAXIMUM_LENGTH } from '@repo/utils/constants/jobs/durable-job-runtime';

// The producer side of a durable job queue: adds jobs to a Redis Stream.
//
// Backend routes and orchestrators call `enqueueJob`; a `RedisStreamJobConsumer` in a worker
// reads the jobs back. A short-lived "dedupe" key makes sure the same job id is only added once
// within a time window, so a client that retries its request does not start the job twice.
// Built by spec 01.

// The producer side of a durable job queue: adds jobs to a Redis Stream.
//
// Backend routes and orchestrators call `enqueueJob`; a `RedisStreamJobConsumer` in a worker
// reads the jobs back. A short-lived "dedupe" key makes sure the same job id is only added once
// within a time window, so a client that retries its request does not start the job twice.
// Built by spec 01.
// The producer side of a durable job queue: adds jobs to a Redis Stream.
//
// Backend routes and orchestrators call `enqueueJob`; a `RedisStreamJobConsumer` in a worker
// reads the jobs back. A short-lived "dedupe" key makes sure the same job id is only added once
// within a time window, so a client that retries its request does not start the job twice.
// Built by spec 01.
// The producer side of a durable job queue: adds jobs to a Redis Stream.
//
// Backend routes and orchestrators call `enqueueJob`; a `RedisStreamJobConsumer` in a worker
// reads the jobs back. A short-lived "dedupe" key makes sure the same job id is only added once
// within a time window, so a client that retries its request does not start the job twice.
// Built by spec 01.
import { createRedisCommandClient } from '../redis/redis-command-client';
import { logPipelineRuntime, readErrorMessage } from '../runtime/pipeline-runtime-logger';

import { systemClock } from './job-queue-types';

import type {
  Clock,
  EnqueueJobInput,
  EnqueueJobResult,
  JobEnvelope,
  JobQueueProducer,
  RedisCommandClient,
} from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';
import type { RedisStreamJobQueueOptions } from '@repo/shared-types/durable-job-runtime/queue/redis-stream-job-queue';

/** Safety cap on the job stream. Finished jobs are deleted, so it normally stays tiny. */
export { JOB_STREAM_MAXIMUM_LENGTH } from '@repo/utils/constants/jobs/durable-job-runtime';
/** Every stream entry has exactly one field, holding the job envelope as JSON. */
export const JOB_ENVELOPE_FIELD_NAME = 'envelope';

export class RedisStreamJobQueue<TPayload> implements JobQueueProducer<TPayload> {
  private readonly commandClient: RedisCommandClient;
  private readonly clock: Clock;

  constructor(private readonly options: RedisStreamJobQueueOptions) {
    this.commandClient =
      options.createCommandClient?.() ?? createRedisCommandClient(options.redisUrl);
    this.clock = options.clock ?? systemClock;
  }

  async enqueueJob(input: EnqueueJobInput<TPayload>): Promise<EnqueueJobResult> {
    const streamKey = this.options.streamKey;
    const deduplicationKey = `dedupe:${streamKey}:${input.jobId}`;

    // Step 1: remember this job id for a while. NX = only if nobody set it yet.
    const seconds = input.deduplicateForSeconds ?? this.options.defaultDeduplicateForSeconds;
    const deduplicationReply = await this.commandClient.send('SET', [
      deduplicationKey,
      '1',
      'NX',
      'EX',
      String(seconds),
    ]);
    if (deduplicationReply === null) {
      logPipelineRuntime('info', 'queue.enqueue.duplicate', { streamKey, jobId: input.jobId });
      return { status: 'duplicate', streamEntryId: null };
    }

    // Step 2: build the envelope. A new job is available straight away.
    const now = this.clock.now().toISOString();
    const envelope: JobEnvelope<TPayload> = {
      jobId: input.jobId,
      attempt: 1,
      enqueuedAt: now,
      availableAt: now,
      traceId: input.traceId ?? randomUUID(),
      payload: input.payload,
    };

    // Step 3: add the job to the end of the stream and get back its id.
    try {
      const streamEntryId = await this.commandClient.send('XADD', [
        streamKey,
        'MAXLEN',
        '~',
        String(JOB_STREAM_MAXIMUM_LENGTH),
        '*',
        JOB_ENVELOPE_FIELD_NAME,
        JSON.stringify(envelope),
      ]);
      return { status: 'enqueued', streamEntryId: String(streamEntryId) };
    } catch (error) {
      await this.forgetDeduplicationKey(deduplicationKey, input.jobId);
      logPipelineRuntime('error', 'queue.enqueue.failed', {
        streamKey,
        jobId: input.jobId,
        errorMessage: readErrorMessage(error),
      });
      throw error;
    }
  }

  /** The job never reached the stream, so the caller's retry must not look like a duplicate. */
  private async forgetDeduplicationKey(deduplicationKey: string, jobId: string): Promise<void> {
    try {
      // Delete the dedupe key so the same job id can be enqueued again.
      await this.commandClient.send('DEL', [deduplicationKey]);
    } catch (error) {
      // Safe to continue: the key expires by itself at the end of the window.
      logPipelineRuntime('warn', 'queue.enqueue.failed', {
        streamKey: this.options.streamKey,
        jobId,
        step: 'undo_dedupe',
        errorMessage: readErrorMessage(error),
      });
    }
  }
}
