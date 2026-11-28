/**
 * The one OpenRouter client every code-writing call goes through (spec 05 of feature
 * 001-architecture-revamp). It times out on silence and on total duration, treats every finish
 * reason other than a normal stop as a typed failure, continues a length-cut reply from the last
 * complete boundary tag, survives malformed lines, retries once on a fallback model when nothing
 * was streamed yet, and writes one `llm_call` ledger row per call.
 */
import { logPlanProcess } from '@repo/config/plans';
import { type Clock, systemClock } from '@repo/pipeline-runtime';

import { serviceConfiguration } from '../../config/service-config';
import { type LlmCallLedger, PostgresLlmCallLedger } from './llm-call-ledger-repository';
import { shouldRetryWithFallbackModel } from './llm-model-fallback';
import {
  LlmCallFailedError,
  type LlmChatMessage,
  type LlmChatRequest,
  type LlmChatResult,
  type LlmFinishReason,
  type LlmStreamClient,
  type LlmStreamHandlers,
} from './llm-types';
import { mapOpenRouterFinishReason, parseOpenRouterStreamLine } from './openrouter-chunk-parser';
import { ServerSentEventLineReader } from './sse-line-reader';
import { realTimerScheduler, type TimerHandle, type TimerScheduler } from './timer-scheduler';

export const OPENROUTER_CHAT_COMPLETIONS_URL = 'https://openrouter.ai/api/v1/chat/completions';
export const MAXIMUM_MALFORMED_LINES_PER_STREAM = 20;
export const PROVIDER_ERROR_BODY_PREVIEW_CHARACTERS = 500;
/** Used when no ledgerTimeoutMs is injected; production passes LLM_LEDGER_TIMEOUT_MS. */
export const DEFAULT_LEDGER_TIMEOUT_MS = 2_000;
export const CONTINUATION_PROMPT =
  'Continue exactly where you stopped. Do not repeat anything you already wrote. Start with the next action.';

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
  /** Defaults to logPlanProcess; tests pass a collecting logger. */
  log?: typeof logPlanProcess;
};

/** Running text and counters of one streamChatCompletion call (all attempts and continuations). */
type CallProgress = {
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

type AttemptKind = 'primary' | 'fallback';

/** rawFinishReason is the provider's own label, kept for error messages (review 05 F3). */
type StreamOutcome = { finishReason: LlmFinishReason | null; rawFinishReason: string | null };

type StreamState = {
  finishReason: LlmFinishReason | null;
  rawFinishReason: string | null;
  malformedLineCount: number;
};

type ResponseBodyStream = NonNullable<Response['body']>;
type ResponseBodyIterator = ReturnType<ResponseBodyStream[typeof Symbol.asyncIterator]>;

export class OpenRouterLlmStreamClient implements LlmStreamClient {
  private readonly log: typeof logPlanProcess;

  constructor(private readonly dependencies: OpenRouterLlmStreamClientDependencies) {
    this.log = dependencies.log ?? logPlanProcess;
  }

  async streamChatCompletion(
    request: LlmChatRequest,
    handlers: LlmStreamHandlers = {}
  ): Promise<LlmChatResult> {
    // Step 1: no API key means no HTTP request at all.
    const apiKey = this.dependencies.apiKey;
    if (apiKey === undefined || apiKey === null || apiKey === '') {
      return this.failBecauseApiKeyIsMissing(request);
    }

    // Step 2: one progress object carries the whole call.
    const progress = this.createCallProgress(request);

    // Step 3: the total timer bounds every attempt and continuation together.
    const totalTimer = this.startTotalTimer(progress);
    try {
      // Step 4: primary model, then at most one fallback attempt.
      await this.runPrimaryThenMaybeFallback(request, handlers, progress, apiKey);
    } catch (error) {
      await this.recordFailedCall(request, progress, error);
      throw error;
    } finally {
      // Step 5: never leave the total timer pending.
      this.dependencies.timerScheduler.clearTimer(totalTimer);
    }

    // Step 6: success.
    return this.recordSucceededCall(request, progress);
  }

  private async failBecauseApiKeyIsMissing(request: LlmChatRequest): Promise<never> {
    const error = new LlmCallFailedError(
      'missing_api_key',
      'OPENROUTER_API_KEY is required to call the model.'
    );
    const progress = this.createCallProgress(request);
    await this.recordFailedCall(request, progress, error);
    throw error;
  }

  private createCallProgress(request: LlmChatRequest): CallProgress {
    return {
      callStartedAtMs: this.nowMs(),
      textSoFar: '',
      chunkIndex: 0,
      continuationCount: 0,
      inputTokens: null,
      outputTokens: null,
      costUsd: null,
      firstTextDeltaAtMs: null,
      modelUsed: request.model,
      lastFinishReason: null,
      totalDeadlineReached: false,
      activeAbortController: null,
    };
  }

  private startTotalTimer(progress: CallProgress): TimerHandle {
    return this.dependencies.timerScheduler.setTimer(() => {
      progress.totalDeadlineReached = true;
      progress.activeAbortController?.abort('total_timeout');
    }, this.dependencies.totalTimeoutMs);
  }

  private async runPrimaryThenMaybeFallback(
    request: LlmChatRequest,
    handlers: LlmStreamHandlers,
    progress: CallProgress,
    apiKey: string
  ): Promise<void> {
    // Step 1: the primary model.
    try {
      await this.runAttemptWithContinuations(request, handlers, progress, apiKey, 'primary');
      return;
    } catch (error) {
      const canRetry =
        error instanceof LlmCallFailedError &&
        shouldRetryWithFallbackModel({
          error,
          hasReceivedFirstTextDelta: progress.firstTextDeltaAtMs !== null,
          currentModel: request.model,
          fallbackModel: request.fallbackModel,
        });
      if (!canRetry || request.fallbackModel === null) throw error;
      this.log('warn', 'codegen.llm.fallback.used', {
        purpose: request.purpose,
        primaryModel: request.model,
        fallbackModel: request.fallbackModel,
        reason: error.reason,
      });
    }

    // Step 2: exactly one fallback attempt; its errors are final.
    progress.modelUsed = request.fallbackModel;
    progress.lastFinishReason = null;
    await this.runAttemptWithContinuations(request, handlers, progress, apiKey, 'fallback');
  }

  private async runAttemptWithContinuations(
    request: LlmChatRequest,
    handlers: LlmStreamHandlers,
    progress: CallProgress,
    apiKey: string,
    attempt: AttemptKind
  ): Promise<void> {
    let messages = request.messages;
    for (;;) {
      // Step 1: one HTTP request.
      const outcome = await this.streamOneHttpRequest(request, handlers, progress, apiKey, {
        attempt,
        messages,
      });
      // Step 2: a normal stop ends the call.
      if (outcome.finishReason === 'stop') {
        this.failIfReplyIsEmpty(progress);
        return;
      }
      // Step 3: a length cut continues from the last complete boundary tag, or fails.
      if (outcome.finishReason === 'length') {
        messages = this.prepareContinuationMessages(request, progress);
        continue;
      }
      // Step 4: every other ending is a typed failure.
      throw this.convertUnusableFinishReasonIntoLlmFailure(outcome);
    }
  }

  private failIfReplyIsEmpty(progress: CallProgress): void {
    if (progress.textSoFar.trim() === '') {
      throw new LlmCallFailedError('empty_response', 'The model returned an empty reply.');
    }
  }

  private prepareContinuationMessages(
    request: LlmChatRequest,
    progress: CallProgress
  ): LlmChatMessage[] {
    const truncatedError = new LlmCallFailedError(
      'truncated',
      'The model reply was cut off by the length limit.'
    );
    const boundaryTag = request.continuationBoundaryTag;
    if (boundaryTag === null || progress.continuationCount >= this.dependencies.maxContinuations) {
      throw truncatedError;
    }
    // Nothing complete to continue from: fail rather than restart mid-file.
    const keptText = cutTextAfterLastBoundaryTag(progress.textSoFar, boundaryTag);
    if (keptText === '') throw truncatedError;

    progress.textSoFar = keptText;
    progress.continuationCount += 1;
    this.log('info', 'codegen.llm.continuation.start', {
      purpose: request.purpose,
      model: progress.modelUsed,
      continuationNumber: progress.continuationCount,
      keptCharacters: keptText.length,
    });
    return [
      ...request.messages,
      { role: 'assistant', content: keptText },
      { role: 'user', content: CONTINUATION_PROMPT },
    ];
  }

  private convertUnusableFinishReasonIntoLlmFailure(outcome: StreamOutcome): LlmCallFailedError {
    const { finishReason, rawFinishReason } = outcome;
    if (finishReason === 'content_filter') {
      return new LlmCallFailedError('content_filtered', 'The model provider blocked this reply.');
    }
    if (finishReason === null) {
      return new LlmCallFailedError(
        'provider_error',
        'The model stream ended without a finish reason.'
      );
    }
    return new LlmCallFailedError(
      'provider_error',
      `The model stopped with finish reason "${rawFinishReason ?? finishReason}".`
    );
  }

  private async streamOneHttpRequest(
    request: LlmChatRequest,
    handlers: LlmStreamHandlers,
    progress: CallProgress,
    apiKey: string,
    options: { attempt: AttemptKind; messages: LlmChatMessage[] }
  ): Promise<StreamOutcome> {
    // Step 1: a fresh abort controller; the total deadline may already have passed.
    const abortController = new AbortController();
    progress.activeAbortController = abortController;
    if (progress.totalDeadlineReached) {
      progress.activeAbortController = null;
      throw this.totalTimeoutError();
    }
    // Step 2: the idle timer for this request.
    const idleTimer = { current: this.startIdleTimer(abortController) };
    try {
      this.logRequestStart(request, progress, options.attempt);
      // Step 3: send the request and check the answer.
      const responseBody = await this.sendRequestAndOpenBody(
        progress.modelUsed,
        options.messages,
        request,
        apiKey,
        abortController
      );
      // Step 4: read the stream line by line.
      return await this.readStreamBody(responseBody, request, handlers, progress, {
        abortController,
        idleTimer,
      });
    } finally {
      // Step 5: never leave the idle timer pending.
      this.dependencies.timerScheduler.clearTimer(idleTimer.current);
      progress.activeAbortController = null;
    }
  }

  private startIdleTimer(abortController: AbortController): TimerHandle {
    return this.dependencies.timerScheduler.setTimer(
      () => abortController.abort('idle_timeout'),
      this.dependencies.idleTimeoutMs
    );
  }

  private logRequestStart(
    request: LlmChatRequest,
    progress: CallProgress,
    attempt: AttemptKind
  ): void {
    this.log('info', 'codegen.llm.request.start', {
      purpose: request.purpose,
      model: progress.modelUsed,
      promptVersion: request.promptVersion,
      turnId: request.turnId,
      codeGenerationId: request.codeGenerationId,
      attempt,
      continuationNumber: progress.continuationCount,
    });
  }

  private async sendRequestAndOpenBody(
    model: string,
    messages: LlmChatMessage[],
    request: LlmChatRequest,
    apiKey: string,
    abortController: AbortController
  ): Promise<ResponseBodyStream> {
    // Step 1: the HTTP request.
    let response: Response;
    try {
      response = await this.dependencies.fetchImplementation(OPENROUTER_CHAT_COMPLETIONS_URL, {
        method: 'POST',
        headers: this.buildRequestHeaders(apiKey),
        body: JSON.stringify(this.buildRequestBody(model, messages, request)),
        signal: abortController.signal as RequestInit['signal'],
      });
    } catch (error) {
      throw this.convertAbortOrNetworkErrorIntoLlmFailure(error, abortController);
    }
    // Step 2: a non-2xx answer names the status and the start of the body.
    if (!response.ok) {
      const bodyText = await response.text().catch(() => '');
      const bodyPreview = bodyText.slice(0, PROVIDER_ERROR_BODY_PREVIEW_CHARACTERS);
      throw new LlmCallFailedError(
        'provider_error',
        `The model provider answered HTTP ${response.status}: ${bodyPreview}`
      );
    }
    // Step 3: a stream needs a body.
    if (response.body === null) {
      throw new LlmCallFailedError('provider_error', 'The model provider sent no response body.');
    }
    return response.body;
  }

  private buildRequestHeaders(apiKey: string): Record<string, string> {
    return {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': this.dependencies.siteUrl,
      'X-Title': this.dependencies.siteName,
    };
  }

  private buildRequestBody(
    model: string,
    messages: LlmChatMessage[],
    request: LlmChatRequest
  ): Record<string, unknown> {
    const body: Record<string, unknown> = {
      model,
      messages,
      temperature: request.temperature,
      stream: true,
      usage: { include: true },
      // kimi-k2.5 otherwise spends the whole budget reasoning (commit d1faae3).
      reasoning: { enabled: false },
    };
    if (request.maxOutputTokens !== null) body.max_tokens = request.maxOutputTokens;
    return body;
  }

  private async readStreamBody(
    responseBody: ResponseBodyStream,
    request: LlmChatRequest,
    handlers: LlmStreamHandlers,
    progress: CallProgress,
    timing: { abortController: AbortController; idleTimer: { current: TimerHandle } }
  ): Promise<StreamOutcome> {
    const lineReader = new ServerSentEventLineReader();
    const streamState: StreamState = {
      finishReason: null,
      rawFinishReason: null,
      malformedLineCount: 0,
    };
    const bodyIterator = responseBody[Symbol.asyncIterator]();
    try {
      for (;;) {
        // Step 1: wait for bytes; a broken connection or our own abort becomes a typed failure.
        const nextRead = await this.readNextBytes(bodyIterator, timing.abortController);
        if (nextRead.done) break;
        // Step 2: every byte (keep-alive comments included) proves the provider is alive.
        this.resetIdleTimerBecauseBytesArrived(timing);
        // Step 3: handle every complete line; [DONE] stops reading.
        for (const line of lineReader.pushBytes(nextRead.value)) {
          const reachedDone = await this.handleLine(line, request, handlers, progress, streamState);
          if (reachedDone) return this.streamOutcomeOf(streamState);
        }
      }
      // Step 4: a last line without a newline.
      for (const line of lineReader.finish()) {
        const reachedDone = await this.handleLine(line, request, handlers, progress, streamState);
        if (reachedDone) break;
      }
      return this.streamOutcomeOf(streamState);
    } finally {
      // Stops the HTTP body when we leave early ([DONE], a failure).
      bodyIterator.return?.().catch(() => undefined);
    }
  }

  private streamOutcomeOf(streamState: StreamState): StreamOutcome {
    return {
      finishReason: streamState.finishReason,
      rawFinishReason: streamState.rawFinishReason,
    };
  }

  private async readNextBytes(
    bodyIterator: ResponseBodyIterator,
    abortController: AbortController
  ) {
    try {
      return await bodyIterator.next();
    } catch (error) {
      throw this.convertAbortOrNetworkErrorIntoLlmFailure(error, abortController);
    }
  }

  private resetIdleTimerBecauseBytesArrived(timing: {
    abortController: AbortController;
    idleTimer: { current: TimerHandle };
  }): void {
    this.dependencies.timerScheduler.clearTimer(timing.idleTimer.current);
    timing.idleTimer.current = this.startIdleTimer(timing.abortController);
  }

  /** Returns true when the line was [DONE]. */
  private async handleLine(
    line: string,
    request: LlmChatRequest,
    handlers: LlmStreamHandlers,
    progress: CallProgress,
    streamState: StreamState
  ): Promise<boolean> {
    const parsed = parseOpenRouterStreamLine(line);
    if (parsed.kind === 'ignore') return false;
    if (parsed.kind === 'done') return true;
    if (parsed.kind === 'malformed') {
      this.countMalformedLine(request, progress, streamState);
      return false;
    }
    if (parsed.kind === 'provider_error') {
      throw new LlmCallFailedError('provider_error', parsed.message);
    }
    if (parsed.textDelta !== '') {
      await this.acceptTextDelta(parsed.textDelta, request, handlers, progress);
    }
    if (parsed.finishReason !== null) {
      streamState.rawFinishReason = parsed.finishReason;
      streamState.finishReason = mapOpenRouterFinishReason(parsed.finishReason);
      progress.lastFinishReason = streamState.finishReason;
    }
    if (parsed.usage !== null) {
      progress.inputTokens = addNullable(progress.inputTokens, parsed.usage.inputTokens);
      progress.outputTokens = addNullable(progress.outputTokens, parsed.usage.outputTokens);
      progress.costUsd = addNullable(progress.costUsd, parsed.usage.costUsd);
    }
    return false;
  }

  private countMalformedLine(
    request: LlmChatRequest,
    progress: CallProgress,
    streamState: { malformedLineCount: number }
  ): void {
    streamState.malformedLineCount += 1;
    this.log('warn', 'codegen.llm.stream.malformed_line', {
      purpose: request.purpose,
      model: progress.modelUsed,
      malformedLineCount: streamState.malformedLineCount,
    });
    if (streamState.malformedLineCount > MAXIMUM_MALFORMED_LINES_PER_STREAM) {
      throw new LlmCallFailedError(
        'provider_error',
        'The model stream sent too many unreadable lines.'
      );
    }
  }

  private async acceptTextDelta(
    textDelta: string,
    request: LlmChatRequest,
    handlers: LlmStreamHandlers,
    progress: CallProgress
  ): Promise<void> {
    progress.textSoFar += textDelta;
    if (progress.firstTextDeltaAtMs === null) {
      progress.firstTextDeltaAtMs = this.nowMs();
      this.log('info', 'codegen.llm.first_token', {
        purpose: request.purpose,
        model: progress.modelUsed,
        timeToFirstTokenMs: progress.firstTextDeltaAtMs - progress.callStartedAtMs,
      });
    }
    // A throwing handler is a programming error: it propagates as-is (spec 05 E12).
    await handlers.onTextDelta?.(textDelta, progress.chunkIndex);
    progress.chunkIndex += 1;
  }

  private convertAbortOrNetworkErrorIntoLlmFailure(
    error: unknown,
    abortController: AbortController
  ): LlmCallFailedError {
    const abortReason: unknown = abortController.signal.reason;
    if (abortController.signal.aborted && abortReason === 'total_timeout') {
      return this.totalTimeoutError();
    }
    if (abortController.signal.aborted && abortReason === 'idle_timeout') {
      return new LlmCallFailedError(
        'idle_timeout',
        `The model sent nothing for ${this.dependencies.idleTimeoutMs} ms.`
      );
    }
    const detail = error instanceof Error ? error.message : String(error);
    return new LlmCallFailedError(
      'provider_error',
      `Could not reach the model provider: ${detail}`
    );
  }

  private totalTimeoutError(): LlmCallFailedError {
    return new LlmCallFailedError(
      'total_timeout',
      `The model did not finish within ${this.dependencies.totalTimeoutMs} ms.`
    );
  }

  private async recordSucceededCall(
    request: LlmChatRequest,
    progress: CallProgress
  ): Promise<LlmChatResult> {
    const latencyMs = this.nowMs() - progress.callStartedAtMs;
    const timeToFirstTokenMs = this.timeToFirstTokenMs(progress);
    await this.writeLedgerRowSafely(request, progress, {
      status: 'succeeded',
      latencyMs,
      errorMessage: null,
    });
    this.log('info', 'codegen.llm.request.completed', {
      purpose: request.purpose,
      model: progress.modelUsed,
      finishReason: 'stop',
      latencyMs,
      inputTokens: progress.inputTokens,
      outputTokens: progress.outputTokens,
      continuationCount: progress.continuationCount,
    });
    return {
      text: progress.textSoFar,
      finishReason: 'stop',
      modelUsed: progress.modelUsed,
      inputTokens: progress.inputTokens,
      outputTokens: progress.outputTokens,
      latencyMs,
      timeToFirstTokenMs,
      continuationCount: progress.continuationCount,
    };
  }

  private async recordFailedCall(
    request: LlmChatRequest,
    progress: CallProgress,
    error: unknown
  ): Promise<void> {
    const latencyMs = this.nowMs() - progress.callStartedAtMs;
    const reason = error instanceof LlmCallFailedError ? error.reason : 'unexpected_error';
    const message = error instanceof Error ? error.message : String(error);
    this.log('error', 'codegen.llm.request.failed', {
      purpose: request.purpose,
      model: progress.modelUsed,
      reason,
      latencyMs,
    });
    await this.writeLedgerRowSafely(request, progress, {
      status: 'failed',
      latencyMs,
      errorMessage: `${reason}: ${message}`,
    });
  }

  /**
   * A ledger failure is logged and never changes the call's result (spec 05 R13). The insert is
   * bounded by ledgerTimeoutMs, so a Postgres host that stops answering cannot hold the result back
   * (review 05 F1).
   */
  private async writeLedgerRowSafely(
    request: LlmChatRequest,
    progress: CallProgress,
    outcome: { status: 'succeeded' | 'failed'; latencyMs: number; errorMessage: string | null }
  ): Promise<void> {
    const timerScheduler = this.dependencies.timerScheduler;
    let markTimedOut: () => void = () => undefined;
    const timedOut = new Promise<'timed_out'>((resolve) => {
      markTimedOut = () => resolve('timed_out');
    });
    const ledgerTimer = timerScheduler.setTimer(
      () => markTimedOut(),
      this.dependencies.ledgerTimeoutMs ?? DEFAULT_LEDGER_TIMEOUT_MS
    );
    try {
      const insert = this.insertLedgerRow(request, progress, outcome).then(
        () => 'written' as const
      );
      // Promise.race subscribes to the insert, so a late rejection is never unhandled.
      const result = await Promise.race([insert, timedOut]);
      if (result === 'timed_out') this.logLedgerInsertFailure(request, progress, 'timeout');
    } catch (error) {
      this.logLedgerInsertFailure(
        request,
        progress,
        error instanceof Error ? error.message : String(error)
      );
    } finally {
      timerScheduler.clearTimer(ledgerTimer);
    }
  }

  private insertLedgerRow(
    request: LlmChatRequest,
    progress: CallProgress,
    outcome: { status: 'succeeded' | 'failed'; latencyMs: number; errorMessage: string | null }
  ): Promise<void> {
    return this.dependencies.ledger.recordLlmCall({
      turnId: request.turnId,
      codeGenerationId: request.codeGenerationId,
      purpose: request.purpose,
      model: progress.modelUsed,
      promptVersion: request.promptVersion,
      status: outcome.status,
      finishReason: progress.lastFinishReason,
      inputTokens: progress.inputTokens,
      outputTokens: progress.outputTokens,
      costUsd: progress.costUsd,
      latencyMs: outcome.latencyMs,
      timeToFirstTokenMs: this.timeToFirstTokenMs(progress),
      continuationCount: progress.continuationCount,
      errorMessage: outcome.errorMessage,
    });
  }

  private logLedgerInsertFailure(
    request: LlmChatRequest,
    progress: CallProgress,
    error: string
  ): void {
    this.log('error', 'codegen.llm.ledger.insert_failed', {
      purpose: request.purpose,
      model: progress.modelUsed,
      error,
    });
  }

  private timeToFirstTokenMs(progress: CallProgress): number | null {
    if (progress.firstTextDeltaAtMs === null) return null;
    return progress.firstTextDeltaAtMs - progress.callStartedAtMs;
  }

  private nowMs(): number {
    return this.dependencies.clock.now().getTime();
  }
}

/** Keeps text up to the end of the last copy of the tag; '' when the tag never appears. */
export function cutTextAfterLastBoundaryTag(text: string, boundaryTag: string): string {
  const lastIndex = text.lastIndexOf(boundaryTag);
  if (lastIndex === -1) return '';
  return text.slice(0, lastIndex + boundaryTag.length);
}

function addNullable(runningTotal: number | null, addition: number | null): number | null {
  if (addition === null) return runningTotal;
  return (runningTotal ?? 0) + addition;
}

/** Production wiring: real fetch, Postgres ledger, real timers, service configuration. */
export function createOpenRouterLlmStreamClient(): LlmStreamClient {
  return new OpenRouterLlmStreamClient({
    apiKey: serviceConfiguration.openRouterApiKey,
    fetchImplementation: fetch,
    ledger: new PostgresLlmCallLedger(),
    timerScheduler: realTimerScheduler,
    clock: systemClock,
    idleTimeoutMs: serviceConfiguration.llmIdleTimeoutMs,
    totalTimeoutMs: serviceConfiguration.llmTotalTimeoutMs,
    maxContinuations: serviceConfiguration.llmMaxContinuations,
    siteUrl: serviceConfiguration.openRouterSiteUrl,
    siteName: serviceConfiguration.openRouterSiteName,
    ledgerTimeoutMs: serviceConfiguration.llmLedgerTimeoutMs,
  });
}
