import { hostname } from 'node:os';

import {
  MAXIMUM_RETRY_WAIT_MS,
  STOP_WAIT_FOR_IN_FLIGHT_JOBS_MS,
  MINIMUM_RECLAIM_INTERVAL_MS,
  RECLAIM_BATCH_SIZE,
  STOP_POLL_INTERVAL_MS,
  READ_FAILURE_PAUSE_MS,
  INVALID_ENVELOPE_MESSAGE,
  CRASHED_WORKER_MESSAGE,
} from '@repo/utils/constants/jobs/durable-job-runtime';

// The worker side of a durable job queue: reads jobs from a Redis Stream and runs them.
//
// Consumer group: a named reader of a stream that remembers which entries it already handed
// out. Several workers join the same group and each entry goes to exactly one of them.
// Pending entry: an entry the group handed to a worker that has not confirmed it yet. If the
// worker crashes, the entry stays pending, so the job is never lost.
// Acknowledge: the worker tells the group "this entry is done" (`XACK`), which removes it from
// the pending list. We also delete the entry (`XDEL`) so the stream only holds open work.
// Lease: while a job runs, its worker keeps "touching" the pending entry (`XCLAIM … 0`). An entry
// nobody touched for `reclaimIdleAfterMs` belongs to a crashed worker and is taken over.
//
// Workers build one `RedisStreamJobConsumer` per queue and call `start()` / `stop()`.
// Built by spec 01.

// The worker side of a durable job queue: reads jobs from a Redis Stream and runs them.
//
// Consumer group: a named reader of a stream that remembers which entries it already handed
// out. Several workers join the same group and each entry goes to exactly one of them.
// Pending entry: an entry the group handed to a worker that has not confirmed it yet. If the
// worker crashes, the entry stays pending, so the job is never lost.
// Acknowledge: the worker tells the group "this entry is done" (`XACK`), which removes it from
// the pending list. We also delete the entry (`XDEL`) so the stream only holds open work.
// Lease: while a job runs, its worker keeps "touching" the pending entry (`XCLAIM … 0`). An entry
// nobody touched for `reclaimIdleAfterMs` belongs to a crashed worker and is taken over.
//
// Workers build one `RedisStreamJobConsumer` per queue and call `start()` / `stop()`.
// Built by spec 01.
// The worker side of a durable job queue: reads jobs from a Redis Stream and runs them.
//
// Consumer group: a named reader of a stream that remembers which entries it already handed
// out. Several workers join the same group and each entry goes to exactly one of them.
// Pending entry: an entry the group handed to a worker that has not confirmed it yet. If the
// worker crashes, the entry stays pending, so the job is never lost.
// Acknowledge: the worker tells the group "this entry is done" (`XACK`), which removes it from
// the pending list. We also delete the entry (`XDEL`) so the stream only holds open work.
// Lease: while a job runs, its worker keeps "touching" the pending entry (`XCLAIM … 0`). An entry
// nobody touched for `reclaimIdleAfterMs` belongs to a crashed worker and is taken over.
//
// Workers build one `RedisStreamJobConsumer` per queue and call `start()` / `stop()`.
// Built by spec 01.
// The worker side of a durable job queue: reads jobs from a Redis Stream and runs them.
//
// Consumer group: a named reader of a stream that remembers which entries it already handed
// out. Several workers join the same group and each entry goes to exactly one of them.
// Pending entry: an entry the group handed to a worker that has not confirmed it yet. If the
// worker crashes, the entry stays pending, so the job is never lost.
// Acknowledge: the worker tells the group "this entry is done" (`XACK`), which removes it from
// the pending list. We also delete the entry (`XDEL`) so the stream only holds open work.
// Lease: while a job runs, its worker keeps "touching" the pending entry (`XCLAIM … 0`). An entry
// nobody touched for `reclaimIdleAfterMs` belongs to a crashed worker and is taken over.
//
// Workers build one `RedisStreamJobConsumer` per queue and call `start()` / `stop()`.
// Built by spec 01.
import { createRedisCommandClient } from '../redis/redis-command-client';
import { readErrorMessage } from '../runtime/pipeline-runtime-logger';

import { PermanentJobFailure, systemClock } from './job-queue-types';
import {
  readEntriesFromAutoClaimReply,
  readEnvelopeFromStreamEntry,
  readStreamEntriesFromReply,
} from './redis-stream-entry-parsers';
import {
  acknowledgeAndDeleteEntry,
  extendEntryLease,
  moveEntryToDeadLetterStream,
  scheduleRetryForFailedJob,
} from './redis-stream-job-commands';

import type { PipelineLogLevel } from '@repo/shared-types/durable-job-runtime/index';
import type {
  Clock,
  JobConsumerOptions,
  JobEnvelope,
  LeaseTimers,
  RedisCommandClient,
} from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';
import type { RawStreamEntry } from '@repo/shared-types/durable-job-runtime/queue/redis-stream-entry-parsers';
import type { JobOrError } from '@repo/shared-types/durable-job-runtime/queue/redis-stream-job-consumer';

export {
  readEnvelopeFromStreamEntry,
  readStreamEntriesFromReply,
} from './redis-stream-entry-parsers';

/** A retry never waits longer than this, even if its availableAt is further away. */

/** How long `stop()` waits for running jobs before it gives up on them (they get reclaimed). */
export { STOP_WAIT_FOR_IN_FLIGHT_JOBS_MS } from '@repo/utils/constants/jobs/durable-job-runtime';
/** The reclaim loop never runs more often than this. */

/** How many crashed entries one reclaim round takes over. */

/** The delay before the next attempt; attempts past the list reuse its last value. */
function chooseRetryDelayMs(retryDelaysMs: readonly number[], attempt: number): number {
  return retryDelaysMs[attempt - 1] ?? retryDelaysMs[retryDelaysMs.length - 1] ?? 0;
}

/** A name unique to this process and loop, e.g. `codegen-host-1234-0`. */
function buildWorkerName(prefix: string, loopIndex: number | string): string {
  return `${prefix}-${hostname()}-${process.pid}-${loopIndex}`;
}

export class RedisStreamJobConsumer<TPayload> {
  private isStopping = false;
  private hasStopped = false;
  private readonly clock: Clock;
  private readonly sleep: (milliseconds: number) => Promise<void>;
  private readonly leaseTimers: LeaseTimers;
  private readonly commandClients: RedisCommandClient[] = [];
  private readonly runningLoops: Promise<void>[] = [];
  private readonly inFlightJobs = new Set<string>();
  private readonly leaseTimerHandles = new Map<string, unknown>();

  constructor(private readonly options: JobConsumerOptions<TPayload>) {
    this.clock = options.clock ?? systemClock;
    this.sleep = options.sleep ?? waitMilliseconds;
    this.leaseTimers = options.leaseTimers ?? systemLeaseTimers;
  }

  /** Resolves once the read loops are running. */
  async start(): Promise<void> {
    // Step 1: make sure the consumer group exists.
    await this.createConsumerGroupIfMissing();

    // Step 2: start the read loops. They run until stop(), so they are not awaited here.
    for (let loopIndex = 0; loopIndex < this.options.concurrency; loopIndex += 1) {
      this.runningLoops.push(this.runReadLoop(loopIndex));
    }

    // Step 3: start the loop that takes over entries of crashed workers.
    this.runningLoops.push(this.runReclaimLoop());
    this.log('info', 'consumer.started', { concurrency: this.options.concurrency });
  }

  /** Stops reading and waits for in-flight jobs (up to 30 s). */
  async stop(): Promise<void> {
    if (this.hasStopped) return;
    this.isStopping = true;
    this.log('info', 'stopping', { inFlightJobs: this.inFlightJobs.size });

    let waitedMs = 0;
    while (this.inFlightJobs.size > 0 && waitedMs < STOP_WAIT_FOR_IN_FLIGHT_JOBS_MS) {
      await this.sleep(STOP_POLL_INTERVAL_MS);
      waitedMs += STOP_POLL_INTERVAL_MS;
    }

    // Unacknowledged entries stay pending; another worker reclaims them later. Their lease
    // timers must stop, or the renewals would keep the entries away from the reclaimer.
    const abandonedJobs = this.inFlightJobs.size;
    for (const handle of this.leaseTimerHandles.values()) this.leaseTimers.clearInterval(handle);
    this.leaseTimerHandles.clear();
    for (const client of this.commandClients) client.close();
    this.hasStopped = true;
    this.log('info', 'stopped', { abandonedJobs });
  }

  private openCommandClient(): RedisCommandClient {
    const client =
      this.options.createCommandClient?.() ?? createRedisCommandClient(this.options.redisUrl);
    this.commandClients.push(client);
    return client;
  }

  private async createConsumerGroupIfMissing(): Promise<void> {
    const client = this.openCommandClient();
    try {
      // Create the group, reading from the very first entry; MKSTREAM creates an empty stream.
      await client.send('XGROUP', [
        'CREATE',
        this.options.streamKey,
        this.options.groupName,
        '0',
        'MKSTREAM',
      ]);
    } catch (error) {
      // BUSYGROUP means another worker created the group already: that is what we wanted.
      if (!readErrorMessage(error).includes('BUSYGROUP')) throw error;
    }
  }

  private async runReadLoop(loopIndex: number): Promise<void> {
    const client = this.openCommandClient();
    const workerName = buildWorkerName(this.options.workerNamePrefix, loopIndex);

    while (!this.isStopping) {
      try {
        // Wait up to blockTimeoutMs for one entry no worker in the group has seen yet (">").
        const reply = await client.send('XREADGROUP', [
          'GROUP',
          this.options.groupName,
          workerName,
          'COUNT',
          '1',
          'BLOCK',
          String(this.options.blockTimeoutMs),
          'STREAMS',
          this.options.streamKey,
          '>',
        ]);
        for (const entry of readStreamEntriesFromReply(reply)) {
          // stop() may have run while the reply was on its way: leave the entry for reclaim.
          if (this.isStopping) return;
          // Counted as in flight before the first await, so stop() waits for it.
          this.inFlightJobs.add(entry.entryId);
          try {
            await this.processStreamEntry(entry, workerName, client);
          } finally {
            this.inFlightJobs.delete(entry.entryId);
          }
        }
      } catch (error) {
        if (this.isStopping) return;
        this.log('error', 'read.failed', { workerName, errorMessage: readErrorMessage(error) });
        await this.sleep(READ_FAILURE_PAUSE_MS);
      }
    }
  }

  private async processStreamEntry(
    entry: RawStreamEntry,
    workerName: string,
    client: RedisCommandClient
  ): Promise<void> {
    this.log('debug', 'entry.received', { entryId: entry.entryId, workerName });

    // Step 1 + 2: read the envelope and the payload; a broken one can never succeed.
    const { job, errorMessage } = this.readJobFromStreamEntry(entry);
    if (job === null) {
      await this.deadLetterAndAcknowledge({ entry, job: null, errorMessage, client });
      return;
    }

    // Step 3: a retry may have to wait for its availableAt.
    const isAvailable = await this.waitUntilJobIsAvailable(job, entry.entryId, workerName, client);
    // stop() during the wait leaves the entry pending for reclaim (E19).
    if (!isAvailable || this.isStopping) return;

    // Steps 4–8: run the handler while keeping the lease alive.
    await this.runJobWithLease(job, entry, workerName, client);
  }

  private readJobFromStreamEntry(entry: RawStreamEntry): JobOrError<TPayload> {
    const envelope = readEnvelopeFromStreamEntry(entry);
    if (envelope === null) {
      this.log('warn', 'entry.invalid_envelope', { entryId: entry.entryId });
      return { job: null, errorMessage: INVALID_ENVELOPE_MESSAGE };
    }
    try {
      const payload = this.options.parsePayload(envelope.payload);
      return { job: { ...envelope, payload }, errorMessage: null };
    } catch (error) {
      this.log('warn', 'entry.invalid_envelope', { entryId: entry.entryId, jobId: envelope.jobId });
      return { job: null, errorMessage: readErrorMessage(error) };
    }
  }

  /** Sleeps until availableAt (at most MAXIMUM_RETRY_WAIT_MS). False when stop() came first. */
  private async waitUntilJobIsAvailable(
    job: JobEnvelope<TPayload>,
    entryId: string,
    workerName: string,
    client: RedisCommandClient
  ): Promise<boolean> {
    const availableAtMs = new Date(job.availableAt).getTime();
    let waitedMs = 0;
    while (this.clock.now().getTime() < availableAtMs && waitedMs < MAXIMUM_RETRY_WAIT_MS) {
      if (this.isStopping) return false;
      const remainingMs = availableAtMs - this.clock.now().getTime();
      const stepMs = Math.min(
        this.options.leaseExtendIntervalMs,
        remainingMs,
        MAXIMUM_RETRY_WAIT_MS - waitedMs
      );
      await this.sleep(stepMs);
      waitedMs += stepMs;
      await this.extendLease(entryId, workerName, client);
    }
    return true;
  }

  private async runJobWithLease(
    job: JobEnvelope<TPayload>,
    entry: RawStreamEntry,
    workerName: string,
    client: RedisCommandClient
  ): Promise<void> {
    // Step 4: keep the lease alive while the handler runs.
    const extendLease = async (): Promise<void> => {
      await this.extendLease(entry.entryId, workerName, client);
    };
    const leaseTimer = this.leaseTimers.setInterval(
      () => void extendLease(),
      this.options.leaseExtendIntervalMs
    );
    this.leaseTimerHandles.set(entry.entryId, leaseTimer);
    const context = { jobId: job.jobId, workerName, attempt: job.attempt, extendLease };
    const startedAtMs = this.clock.now().getTime();

    // Step 5: run the job.
    let handlerError: unknown = null;
    let hasFailed = false;
    try {
      await this.options.handleJob(job, context);
    } catch (error) {
      hasFailed = true;
      handlerError = error;
    }
    this.leaseTimers.clearInterval(leaseTimer);
    this.leaseTimerHandles.delete(entry.entryId);

    // Step 6 / 7: acknowledge a success, or retry / dead-letter a failure.
    if (hasFailed) {
      await this.handleFailedAttemptIfStillOwner(job, entry, handlerError, workerName, client);
      return;
    }
    await acknowledgeAndDeleteEntry(this.commandContext(client), entry.entryId);
    const durationMs = this.clock.now().getTime() - startedAtMs;
    this.log('info', 'job.succeeded', { jobId: job.jobId, attempt: job.attempt, durationMs });
  }

  /** If the reclaimer took this entry over, it already scheduled the retry: do nothing. */
  private async handleFailedAttemptIfStillOwner(
    job: JobEnvelope<TPayload>,
    entry: RawStreamEntry,
    error: unknown,
    workerName: string,
    client: RedisCommandClient
  ): Promise<void> {
    const isStillOwner = await this.extendLease(entry.entryId, workerName, client);
    if (!isStillOwner) {
      this.log('warn', 'job.lease_lost', { jobId: job.jobId, entryId: entry.entryId });
      return;
    }
    await this.handleFailedAttempt(job, entry, error, client);
  }

  private async handleFailedAttempt(
    job: JobEnvelope<TPayload>,
    entry: RawStreamEntry,
    error: unknown,
    client: RedisCommandClient
  ): Promise<void> {
    const errorMessage = readErrorMessage(error);
    const isPermanent = error instanceof PermanentJobFailure;
    const isLastAttempt = job.attempt >= this.options.maxAttempts;
    if (isPermanent || isLastAttempt) {
      await this.deadLetterAndAcknowledge({ entry, job, errorMessage, client });
      return;
    }

    const delayMs = chooseRetryDelayMs(this.options.retryDelaysMs, job.attempt);
    await scheduleRetryForFailedJob(this.commandContext(client), { job, entry, delayMs });
    this.log('warn', 'job.retry_scheduled', {
      jobId: job.jobId,
      nextAttempt: job.attempt + 1,
      delayMs,
      errorMessage,
    });
  }

  private async deadLetterAndAcknowledge(input: {
    entry: RawStreamEntry;
    job: JobEnvelope<TPayload> | null;
    errorMessage: string;
    client: RedisCommandClient;
  }): Promise<void> {
    const rawEntry = JSON.stringify(input.entry.fields);
    await moveEntryToDeadLetterStream(this.commandContext(input.client), {
      entry: input.entry,
      job: input.job,
      rawEntry,
      errorMessage: input.errorMessage,
    });

    try {
      await this.options.onJobDeadLettered({
        envelope: input.job,
        rawEntry,
        errorMessage: input.errorMessage,
      });
    } catch (error) {
      // Safe to continue: the job is in the dead stream; re-running it would not help.
      this.log('error', 'job.dead_letter_callback_failed', {
        entryId: input.entry.entryId,
        errorMessage: readErrorMessage(error),
      });
    }

    await acknowledgeAndDeleteEntry(this.commandContext(input.client), input.entry.entryId);
    this.log('error', 'job.dead_lettered', {
      jobId: input.job?.jobId ?? null,
      entryId: input.entry.entryId,
      errorMessage: input.errorMessage,
    });
  }

  private async runReclaimLoop(): Promise<void> {
    const client = this.openCommandClient();
    const reclaimerName = buildWorkerName(this.options.workerNamePrefix, 'reclaimer');
    const intervalMs = Math.max(
      MINIMUM_RECLAIM_INTERVAL_MS,
      Math.floor(this.options.reclaimIdleAfterMs / 2)
    );

    while (!this.isStopping) {
      try {
        await this.sleep(intervalMs);
        if (this.isStopping) return;
        await this.reclaimEntriesOfCrashedWorkers(reclaimerName, client);
      } catch (error) {
        if (this.isStopping) return;
        this.log('error', 'read.failed', {
          workerName: reclaimerName,
          errorMessage: readErrorMessage(error),
        });
      }
    }
  }

  private async reclaimEntriesOfCrashedWorkers(
    reclaimerName: string,
    client: RedisCommandClient
  ): Promise<void> {
    // Take over up to RECLAIM_BATCH_SIZE entries that nobody touched for reclaimIdleAfterMs.
    const reply = await client.send('XAUTOCLAIM', [
      this.options.streamKey,
      this.options.groupName,
      reclaimerName,
      String(this.options.reclaimIdleAfterMs),
      '0-0',
      'COUNT',
      String(RECLAIM_BATCH_SIZE),
    ]);

    for (const entry of readEntriesFromAutoClaimReply(reply)) {
      this.log('warn', 'job.reclaimed', { entryId: entry.entryId });
      const { job, errorMessage } = this.readJobFromStreamEntry(entry);
      if (job === null) {
        await this.deadLetterAndAcknowledge({ entry, job: null, errorMessage, client });
        continue;
      }
      // A crash counts as one failed attempt, so a job that always crashes ends dead-lettered.
      await this.handleFailedAttempt(job, entry, new Error(CRASHED_WORKER_MESSAGE), client);
    }
  }

  /**
   * Renews the lease. Returns true only when Redis confirmed this worker still owns the entry;
   * false when it lost it or the call failed (ownership unknown).
   */
  private async extendLease(
    entryId: string,
    workerName: string,
    client: RedisCommandClient
  ): Promise<boolean> {
    try {
      return await extendEntryLease(this.commandContext(client), { entryId, workerName });
    } catch (error) {
      // Safe to continue: the periodic renewal tries again next tick. For a failed attempt,
      // "unknown" must not schedule a retry (the reclaimer may have scheduled one already);
      // the entry stays pending and the reclaimer counts it as one crashed attempt.
      this.log('warn', 'lease.extend_failed', { entryId, errorMessage: readErrorMessage(error) });
      return false;
    }
  }

  private commandContext(client: RedisCommandClient) {
    return {
      client,
      streamKey: this.options.streamKey,
      groupName: this.options.groupName,
      clock: this.clock,
      log: (level: PipelineLogLevel, stage: string, fields: Record<string, string | number>) =>
        this.log(level, stage, fields),
    };
  }

  private log(
    level: PipelineLogLevel,
    stage: string,
    fields: Record<string, string | number | boolean | null> = {}
  ): void {
    this.options.log(level, `queue.${this.options.groupName}.${stage}`, {
      streamKey: this.options.streamKey,
      ...fields,
    });
  }
}

const systemLeaseTimers: LeaseTimers = {
  setInterval: (callback, intervalMs) => setInterval(callback, intervalMs),
  clearInterval: (handle) => clearInterval(handle as ReturnType<typeof setInterval>),
};

function waitMilliseconds(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
