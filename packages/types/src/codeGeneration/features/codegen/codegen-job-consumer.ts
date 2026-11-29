import type { CreateJobRepository } from './create-job-repository';
import type { WorkerEventPublisher } from '../../../events/event-publisher';
import type { Clock } from '../../../pipeline-runtime/job-queue-types';
import type { TurnRepository } from '../turns/turn-repository';

export type CodegenJobConsumerHandle = {
  start(): Promise<void>;
  stop(): Promise<void>;
};

export type CodegenDeadLetterDependencies = {
  turnRepository: TurnRepository;
  createJobRepository: CreateJobRepository;
  eventPublisher: WorkerEventPublisher;
  clock: Clock;
};
