import type { TechStack } from '../../../index';

export type EditTurnDescription = {
  kind: 'edit' | 'repair';
  projectId: string;
  threadId: string;
  turnId: string;
  userId: string;
  baseRevisionId: string;
  techStack: TechStack;
  /** The user's request (edit) or the repair turn's own message (repair). */
  userMessage: string;
};
