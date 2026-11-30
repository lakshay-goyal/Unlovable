import type { Clock } from '../../../../durable-job-runtime/queue/job-queue-types';
import type { PlanProcessLogger } from '../../../../service-integrations/plans/logger';
import type { LlmCallLedger } from '../ledger/llm-call-ledger-repository';
import type { LlmFinishReason } from '../llm-types';
import type { TimerScheduler } from '../streaming/timer-scheduler';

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

export type ResponseBodyStream = ReadableStream<Uint8Array>;

export type ResponseBodyIterator = AsyncIterator<Uint8Array, unknown>;

export type OpenRouterLlmStreamClientDependencies = {
  /** null, undefined and '' all count as missing (spec 05 Q4). */
  apiKey: string | null | undefined;
  fetchImplementation: typeof fetch;
  ledger: LlmCallLedger;
  timerScheduler: TimerScheduler;
  clock: Clock;
  idleTimeoutMs: number;
  totalTimeoutMs: number;
  maxContinuations: number;
  siteUrl: string;
  siteName: string;
  /** Longest wait for the ledger insert before giving up on it (review 05 F1). */
  ledgerTimeoutMs?: number;
  /** Defaults to logGenerationPipelineEvent; tests pass a collecting logger. */
  log?: PlanProcessLogger;
};
