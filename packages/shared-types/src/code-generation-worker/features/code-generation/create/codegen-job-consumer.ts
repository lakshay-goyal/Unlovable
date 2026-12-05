import type { CreateJobRepository } from './create-job-repository';
import type {
  Clock,
  JobQueueProducer,
} from '../../../../durable-job-runtime/queue/job-queue-types';
import type { WorkerEventPublisher } from '../../../../events/event-publisher';
import type { PreviewJobPayload } from '../../../../index';
import type { TurnRepository } from '../../turns/turn-repository';

export type CodegenJobConsumerHandle = {
  start(): Promise<void>;
  stop(): Promise<void>;
};

export type CodegenDeadLetterDependencies = {
  turnRepository: TurnRepository;
  createJobRepository: CreateJobRepository;
  eventPublisher: WorkerEventPublisher;
  clock: Clock;
  previewJobQueue: JobQueueProducer<PreviewJobPayload>;
};
