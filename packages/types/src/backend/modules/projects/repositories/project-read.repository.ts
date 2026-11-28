import type {
  PreviewSessionStatus,
  RevisionSource,
  RevisionBuildStatus,
} from '../../../../projects';

export type ProjectListRow = {
  id: string;
  name: string;
  techStack: string;
  headRevisionId: string | null;
  headRevisionNumber: number | null;
  activePreviewStatus: PreviewSessionStatus | null;
  originPlanId: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type RevisionRow = {
  id: string;
  projectId: string;
  number: number;
  parentRevisionId: string | null;
  turnId: string | null;
  source: RevisionSource;
  fileCount: number;
  bytes: number;
  sha256: string;
  buildStatus: RevisionBuildStatus;
  createdAt: Date;
};

export type PreviewSessionRow = {
  id: string;
  projectId: string;
  revisionId: string | null;
  status: PreviewSessionStatus;
  previewUrl: string | null;
  lastHeartbeatAt: Date | null;
  readyAt: Date | null;
  pausedAt: Date | null;
  errorMessage: string | null;
};
