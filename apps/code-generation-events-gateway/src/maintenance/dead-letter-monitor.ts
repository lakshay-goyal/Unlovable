/**
 * Counts the jobs sitting in this orchestrator's dead-letter streams.
 *
 * A job that failed every retry is moved to `<stream>:dead` by the consumer
 * (spec 01). Nothing else looks at those streams, so this monitor reads `XLEN`
 * of each one, warns when any is above zero, and keeps the latest counts for
 * `GET /health`. Started on an interval by `start-maintenance.ts`.
 */

/**
 * Counts the jobs sitting in this orchestrator's dead-letter streams.
 *
 * A job that failed every retry is moved to `<stream>:dead` by the consumer
 * (spec 01). Nothing else looks at those streams, so this monitor reads `XLEN`
 * of each one, warns when any is above zero, and keeps the latest counts for
 * `GET /health`. Started on an interval by `start-maintenance.ts`.
 */
/**
 * Counts the jobs sitting in this orchestrator's dead-letter streams.
 *
 * A job that failed every retry is moved to `<stream>:dead` by the consumer
 * (spec 01). Nothing else looks at those streams, so this monitor reads `XLEN`
 * of each one, warns when any is above zero, and keeps the latest counts for
 * `GET /health`. Started on an interval by `start-maintenance.ts`.
 */
/**
 * Counts the jobs sitting in this orchestrator's dead-letter streams.
 *
 * A job that failed every retry is moved to `<stream>:dead` by the consumer
 * (spec 01). Nothing else looks at those streams, so this monitor reads `XLEN`
 * of each one, warns when any is above zero, and keeps the latest counts for
 * `GET /health`. Started on an interval by `start-maintenance.ts`.
 */
import type { PipelineLogger } from '@repo/shared-types/durable-job-runtime/index';
import type { RedisCommandClient } from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

export class DeadLetterQueueMonitor {
  private readonly latestCounts = new Map<string, number>();

  constructor(
    private readonly dependencies: {
      commandClient: RedisCommandClient;
      streamKeys: string[];
      log: PipelineLogger;
      serviceName: string;
    }
  ) {}

  /** Reads `XLEN` of every watched stream. A stream that does not exist has length 0. */
  async checkDeadLetterCounts(): Promise<Record<string, number>> {
    const { commandClient, streamKeys, log, serviceName } = this.dependencies;

    // Step 1: read every count first, so a Redis error keeps the previous counts whole.
    const counts: Record<string, number> = {};
    for (const streamKey of streamKeys) {
      const reply = await commandClient.send('XLEN', [streamKey]);
      counts[streamKey] = Number(reply);
    }

    // Step 2: remember them for /health.
    for (const streamKey of streamKeys) {
      this.latestCounts.set(streamKey, counts[streamKey] ?? 0);
    }

    // Step 3: one warning per check when anything is dead-lettered.
    const hasDeadLetters = Object.values(counts).some((count) => count > 0);
    if (hasDeadLetters) {
      log('warn', `${serviceName}.dead_letters.present`, { counts: JSON.stringify(counts) });
    }
    return counts;
  }

  /** The counts from the last successful check; empty before the first one. */
  getLatestCounts(): Record<string, number> {
    return Object.fromEntries(this.latestCounts);
  }
}
