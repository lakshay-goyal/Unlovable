import type { GeneratedCodeFile } from '../../../../index';
import type { BuilderChatTimeline } from '../utils/builder-chat-timeline';
import type { ProjectPreviewPatch } from '../utils/project-preview-state';

type TimelineUpdate = (timeline: BuilderChatTimeline) => BuilderChatTimeline;

export interface UseProjectEditTurnsInput {
  projectId: string | null;
  onTimelineChange: (update: TimelineUpdate) => void;
  onFilesReplaced: (files: GeneratedCodeFile[], revisionNumber: number) => void;
  onPreviewPatch: (patch: ProjectPreviewPatch) => void;
}

export interface UseProjectEditTurnsResult {
  isSubmitting: boolean;
  submitChange: (message: string) => Promise<'started' | 'rejected'>;
}
