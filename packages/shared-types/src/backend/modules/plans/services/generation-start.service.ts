import type { JobQueueProducer } from '../../../../durable-job-runtime/job-queue-types';
import type { WorkerEventPublisher as BackendEventPublisherContract } from '../../../../events/event-publisher';
import type { CodegenJobPayload } from '../../../../index';
import type { CodeGenerationsRepository } from '../repositories/code-generations.repository';
import type { GenerationStartRepository } from '../repositories/generation-start.repository';
import type { PlanRepository } from '../repositories/plans.repository';

export type GenerationStartResult<TStatusCode extends 200 | 202> = {
  statusCode: TStatusCode;
  message: string;
  data: unknown;
};

/** The plan fields a generation is started from. */
export type PlanForGeneration = {
  id: string;
  userId: string;
  prompt: string;
  techStack: string;
  mode: string;
};

export type BackendEventPublisher = BackendEventPublisherContract;

export type GenerationStartDependencies = {
  planRepository: PlanRepository;
  codeGenerationsRepository: CodeGenerationsRepository;
  generationStartRepository: GenerationStartRepository;
  codegenJobQueue: JobQueueProducer<CodegenJobPayload>;
  eventPublisher: BackendEventPublisher;
  assertUserCanStartAnotherGeneration(userId: string): Promise<void>;
  createId(): string;
};
