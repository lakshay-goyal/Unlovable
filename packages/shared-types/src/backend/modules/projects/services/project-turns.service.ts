import type {
  JobQueueProducer,
  Clock,
} from '../../../../durable-job-runtime/queue/job-queue-types';
import type { CodegenJobPayload, ProjectStreamEvent } from '../../../../projects';
import type { ProjectTurnsRepository } from '../repositories/project-turns.repository';

export type ProjectTurnsServiceDependencies = {
  projectTurnsRepository: ProjectTurnsRepository;
  codegenJobQueue: JobQueueProducer<CodegenJobPayload>;
  eventPublisher: {
    publishProjectEventSafely(event: ProjectStreamEvent): Promise<void>;
  };
  assertUserCanStartAnotherGeneration: (userId: string) => Promise<void>;
  createId: () => string;
  clock: Clock;
};

export type CreateEditTurnInput = {
  userId: string;
  projectId: string;
  message: string;
  threadId: string | null;
};
