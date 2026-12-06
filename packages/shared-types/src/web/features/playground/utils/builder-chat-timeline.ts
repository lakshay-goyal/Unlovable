import type { TurnKind } from '../../../../projects';

/** `sending` is an optimistic turn the backend has not accepted yet. */
export type BuilderChatTurnStatus = 'sending' | 'queued' | 'running' | 'completed' | 'failed';

export type BuilderChatPreviewState = 'updating' | 'ready' | 'failed';

/** One request in the builder chat: the user's message and everything the builder did for it. */
export interface BuilderChatTurn {
  /** Stable React key: the local key of an optimistic turn, else `turn-<turnId>`. */
  key: string;
  turnId: string | null;
  kind: TurnKind;
  userMessage: string | null;
  status: BuilderChatTurnStatus;
  createdAt: string;
  /** The model reply streamed so far (edit and repair turns). */
  replyText: string;
  /** The `llm_delta` chunk index expected next; earlier indexes are redeliveries. */
  nextChunkIndex: number;
  appliedPaths: string[];
  failedEdits: { path: string; reason: string }[];
  revisionId: string | null;
  summary: string | null;
  errorMessage: string | null;
  preview: BuilderChatPreviewState | null;
}

export interface BuilderChatTimeline {
  turns: BuilderChatTurn[];
}

export type BuilderChatFileOperation = 'create' | 'update' | 'delete';

type BuilderChatFileStatus = 'writing' | 'done' | 'failed' | 'stopped';

/** One file row under an assistant reply. */
export interface BuilderChatFileStep {
  path: string;
  operation: BuilderChatFileOperation;
  status: BuilderChatFileStatus;
  /** Why the file failed, when it did. */
  detail: string | null;
}

/** What the streamed `<edits>` reply has revealed so far. */
export interface EditReplyProgress {
  summary: string | null;
  edits: { path: string; operation: BuilderChatFileOperation; closed: boolean }[];
}
