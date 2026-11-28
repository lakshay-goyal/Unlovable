import type { JobQueueProducer, Clock } from '../../../../pipeline-runtime/job-queue-types';
import type { PreviewJobPayload, ProjectStreamEvent } from '../../../../projects';
import type { RevisionStore } from '../../../../revisions/revision-types';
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
