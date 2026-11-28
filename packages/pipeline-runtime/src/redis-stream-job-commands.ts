// The Redis commands the job consumer sends for one entry: extend its lease, acknowledge it,
// schedule a retry, move it to the dead-letter stream.
//
// Kept apart from `redis-stream-job-consumer.ts` so each command sits in one small function a
// beginner can read next to the spec's command table. Only the consumer calls these. Spec 01.
import type { PipelineLogLevel } from './index';
import type { Clock, JobEnvelope, RedisCommandClient } from './job-queue-types';
import { readErrorMessage } from './pipeline-runtime-logger';
import type { RawStreamEntry } from './redis-stream-entry-parsers';
import { JOB_ENVELOPE_FIELD_NAME, JOB_STREAM_MAXIMUM_LENGTH } from './redis-stream-job-queue';

/** XACK is tried this many times: a job that succeeded must not run again over a network blip. */
const ACKNOWLEDGE_TRIES = 2;

export type StreamCommandContext = {
  client: RedisCommandClient;
  streamKey: string;
  groupName: string;
  clock: Clock;
  log(level: PipelineLogLevel, stage: string, fields: Record<string, string | number>): void;
};

/** Renews the lease on a pending entry. Returns false when this worker no longer owns it. */
export async function extendEntryLease(
  context: StreamCommandContext,
  input: { entryId: string; workerName: string }
): Promise<boolean> {
  // Claim the entry for this worker again (min idle 0), which resets its idle time.
  // JUSTID: only return the ids. An entry that is no longer pending is not returned.
  const reply = await context.client.send('XCLAIM', [
    context.streamKey,
    context.groupName,
    input.workerName,
    '0',
    input.entryId,
    'JUSTID',
  ]);
  if (!Array.isArray(reply)) return false;
  return reply.map(String).includes(input.entryId);
}

/** Marks the entry done for the group, then removes it from the stream. */
export async function acknowledgeAndDeleteEntry(
  context: StreamCommandContext,
  entryId: string
): Promise<void> {
  for (let tryNumber = 1; tryNumber <= ACKNOWLEDGE_TRIES; tryNumber += 1) {
    try {
      // Tell the group this entry is finished, so it leaves the pending list.
      await context.client.send('XACK', [context.streamKey, context.groupName, entryId]);
      break;
    } catch (error) {
      // Safe to continue: the XDEL below still removes the entry, and the reclaim loop drops a
      // pending id whose entry was deleted instead of running the job again.
      context.log('warn', 'ack.failed', {
        entryId,
        tryNumber,
        errorMessage: readErrorMessage(error),
      });
    }
  }

  // Remove the finished entry so the stream only holds work that is waiting or running.
  await context.client.send('XDEL', [context.streamKey, entryId]);
}

/** Adds the next attempt as a new entry, then acknowledges the failed one (in that order). */
export async function scheduleRetryForFailedJob(
  context: StreamCommandContext,
  input: { job: JobEnvelope<unknown>; entry: RawStreamEntry; delayMs: number }
): Promise<void> {
  const availableAtMs = context.clock.now().getTime() + input.delayMs;
  const retryEnvelope: JobEnvelope<unknown> = {
    ...input.job,
    attempt: input.job.attempt + 1,
    availableAt: new Date(availableAtMs).toISOString(),
  };

  // Add the retry to the end of the stream first: if we crash right after, the job runs twice
  // (handlers are idempotent) instead of being lost.
  await context.client.send('XADD', [
    context.streamKey,
    'MAXLEN',
    '~',
    String(JOB_STREAM_MAXIMUM_LENGTH),
    '*',
    JOB_ENVELOPE_FIELD_NAME,
    JSON.stringify(retryEnvelope),
  ]);
  await acknowledgeAndDeleteEntry(context, input.entry.entryId);
}

/** Copies the entry, with the error and time, into `<stream>:dead`. Does not acknowledge it. */
export async function moveEntryToDeadLetterStream(
  context: StreamCommandContext,
  input: {
    entry: RawStreamEntry;
    job: JobEnvelope<unknown> | null;
    rawEntry: string;
    errorMessage: string;
  }
): Promise<void> {
  // A valid job is stored as its envelope JSON; anything else as the raw text we received.
  const originalEnvelopeText = input.entry.fields[JOB_ENVELOPE_FIELD_NAME] ?? input.rawEntry;
  const envelopeText = input.job ? JSON.stringify(input.job) : originalEnvelopeText;

  // Add the failed job to the dead-letter stream, where people can inspect it later.
  await context.client.send('XADD', [
    `${context.streamKey}:dead`,
    'MAXLEN',
    '~',
    String(JOB_STREAM_MAXIMUM_LENGTH),
    '*',
    JOB_ENVELOPE_FIELD_NAME,
    envelopeText,
    'error',
    input.errorMessage,
    'failedAt',
    context.clock.now().toISOString(),
    'sourceEntryId',
    input.entry.entryId,
  ]);
}
