import type { EditContext } from './context/edit-context-builder';
import type { EditTurnDescription } from './edit-turn-shared-steps';
import type { RevisionFile } from '../../../project-revisions/revision-types';

export type FinishEditTurnInput = {
  turn: EditTurnDescription;
  baseFiles: RevisionFile[];
  context: EditContext;
  replyText: string;
  systemPrompt: string;
  promptVersion: string;
  /** Text the file-rewrite fallback shows as the request. */
  requestForFallbacks: string;
  defaultSummary: string;
};
