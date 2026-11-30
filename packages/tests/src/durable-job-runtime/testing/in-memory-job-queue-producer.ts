/** Records enqueued jobs; a repeated job id is a duplicate until forgotten. */
/** Records enqueued jobs; a repeated job id is a duplicate until forgotten. */
import type {
  EnqueueJobInput,
  EnqueueJobResult,
  JobQueueProducer,
} from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

export class InMemoryJobQueueProducer<TPayload> implements JobQueueProducer<TPayload> {
  readonly enqueuedJobs: EnqueueJobInput<TPayload>[] = [];
  private readonly seenJobIds = new Set<string>();

  async enqueueJob(input: EnqueueJobInput<TPayload>): Promise<EnqueueJobResult> {
    if (this.seenJobIds.has(input.jobId)) {
      return { status: 'duplicate', streamEntryId: null };
    }
    this.seenJobIds.add(input.jobId);
    this.enqueuedJobs.push(input);
    return { status: 'enqueued', streamEntryId: `${this.enqueuedJobs.length}-0` };
  }

  forgetDeduplication(jobId: string): void {
    this.seenJobIds.delete(jobId);
  }
}
