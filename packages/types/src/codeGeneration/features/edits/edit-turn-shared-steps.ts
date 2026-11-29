import type { TechStack } from '../../../index';

/** What one edit or repair turn is about; both processors fill it from their job payload. */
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

export class EditApplyFailedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EditApplyFailedError';
  }
}

export class NoChangesProposedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NoChangesProposedError';
  }
}
