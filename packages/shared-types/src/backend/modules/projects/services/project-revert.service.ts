import type {
  JobQueueProducer,
  Clock,
} from '../../../../durable-job-runtime/queue/job-queue-types';
import type { RevisionStore } from '../../../../project-revisions/revision-types';
import type { PreviewJobPayload, ProjectStreamEvent } from '../../../../projects';
import type { ProjectTurnsRepository } from '../repositories/project-turns.repository';

export type ProjectRevertServiceDependencies = {
  projectTurnsRepository: ProjectTurnsRepository;
  revisionStore: RevisionStore;
  previewJobQueue: JobQueueProducer<PreviewJobPayload>;
  eventPublisher: {
    publishProjectEventSafely(event: ProjectStreamEvent): Promise<void>;
  };
  createId: () => string;
  clock: Clock;
};

export type RevertInput = { userId: string; projectId: string; revisionId: string };
