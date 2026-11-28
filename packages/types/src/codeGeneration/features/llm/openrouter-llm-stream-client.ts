import type { LlmFinishReason } from './llm-types';

/** Running text and counters of one streamChatCompletion call (all attempts and continuations). */
export type CallProgress = {
  callStartedAtMs: number;
  textSoFar: string;
  chunkIndex: number;
  continuationCount: number;
  inputTokens: number | null;
  outputTokens: number | null;
  costUsd: number | null;
  firstTextDeltaAtMs: number | null;
  modelUsed: string;
  lastFinishReason: LlmFinishReason | null;
  totalDeadlineReached: boolean;
  activeAbortController: AbortController | null;
};

export type AttemptKind = 'primary' | 'fallback';

/** rawFinishReason is the provider's own label, kept for error messages (review 05 F3). */
export type StreamOutcome = {
  finishReason: LlmFinishReason | null;
  rawFinishReason: string | null;
};

export type StreamState = {
  finishReason: LlmFinishReason | null;
  rawFinishReason: string | null;
  malformedLineCount: number;
};

export type ResponseBodyStream = NonNullable<Response['body']>;

export type ResponseBodyIterator = ReturnType<ResponseBodyStream[typeof Symbol.asyncIterator]>;
