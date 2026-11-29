import type { PreviewSessionStatus } from '../../../../projects';
import type { db } from '@repo/database';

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

export interface ProjectPreviewRepository {
  findActivePreviewSession(projectId: string): Promise<PreviewSessionRow | null>;
  recordPreviewHeartbeat(input: {
    projectId: string;
    now: Date;
  }): Promise<PreviewSessionRow | null>;
}
export type Database = Pick<typeof db, 'select' | 'update'>;
