import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import {
  MAXIMUM_MALFORMED_LINES_PER_STREAM,
  OPENROUTER_CHAT_COMPLETIONS_URL,
  PROVIDER_ERROR_BODY_PREVIEW_CHARACTERS,
} from '@repo/utils/constants/services/code-generation-worker';

import { LlmCallFailedError } from '../llm-types';
import { ServerSentEventLineReader } from '../streaming/sse-line-reader';

import { mapOpenRouterFinishReason, parseOpenRouterStreamLine } from './openrouter-chunk-parser';

import type {
  LlmChatMessage,
  LlmChatRequest,
  LlmStreamHandlers,
} from '@repo/shared-types/code-generation-worker/features/llm/llm-types';
import type {
  AttemptKind,
  CallProgress,
  OpenRouterLlmStreamClientDependencies,
  ResponseBodyIterator,
  ResponseBodyStream,
  StreamOutcome,
  StreamState,
} from '@repo/shared-types/code-generation-worker/features/llm/openrouter/openrouter-llm-stream-client';
import type { TimerHandle } from '@repo/shared-types/code-generation-worker/features/llm/streaming/timer-scheduler';

export class OpenRouterHttpStream {
  private readonly log: typeof logGenerationPipelineEvent;
  constructor(private readonly dependencies: OpenRouterLlmStreamClientDependencies) {
    this.log = dependencies.log ?? logGenerationPipelineEvent;
  }

  async streamOneHttpRequest(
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
        signal: abortController.signal,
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
    return response.body as ResponseBodyStream;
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
      progress.firstTextDeltaAtMs = this.dependencies.clock.now().getTime();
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
}
function addNullable(runningTotal: number | null, addition: number | null): number | null {
  if (addition === null) return runningTotal;
  return (runningTotal ?? 0) + addition;
}
