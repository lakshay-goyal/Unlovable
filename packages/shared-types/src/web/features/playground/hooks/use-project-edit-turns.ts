import type { GeneratedCodeFile } from '../../../../index';
import type { ProjectPreviewPatch } from '../utils/project-preview-state';
import type { PlaygroundChatMessage } from '../utils/project-turn-chat';

export type ChatMessagesUpdate = (messages: PlaygroundChatMessage[]) => PlaygroundChatMessage[];

export interface UseProjectEditTurnsInput {
  projectId: string | null;
  onChatMessagesChange: (update: ChatMessagesUpdate) => void;
  onFilesReplaced: (files: GeneratedCodeFile[], revisionNumber: number) => void;
  onPreviewPatch: (patch: ProjectPreviewPatch) => void;
}

export interface UseProjectEditTurnsResult {
  isSubmitting: boolean;
  submitChange: (message: string) => Promise<'started' | 'rejected'>;
}
