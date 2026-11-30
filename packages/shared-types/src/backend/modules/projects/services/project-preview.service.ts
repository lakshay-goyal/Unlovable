import type {
  JobQueueProducer,
  Clock,
} from '../../../../durable-job-runtime/queue/job-queue-types';
import type {
  EnsurePreviewResponseData,
  PreviewHeartbeatAction,
  PreviewJobPayload,
} from '../../../../projects';
import type { ProjectPreviewRepository } from '../repositories/project-preview.repository';

export type EnsurePreviewResult = {
  httpStatus: 200 | 202;
  data: EnsurePreviewResponseData;
};

export type HeartbeatFollowUp = {
  action: PreviewHeartbeatAction;
  shouldEnqueueEnsure: boolean;
};

export type OwnedProject = { id: string; userId: string; headRevisionId: string | null };

export type ProjectWithHead = OwnedProject & { headRevisionId: string };

export type PreviewRequest = { userId: string; projectId: string };

export type ProjectPreviewServiceDependencies = {
  repository: ProjectPreviewRepository;
  previewJobQueue: JobQueueProducer<PreviewJobPayload>;
  findOwnedProject: (input: PreviewRequest) => Promise<OwnedProject>;
  clock: Clock;
  configuration: { heartbeatIntervalMs: number };
};
