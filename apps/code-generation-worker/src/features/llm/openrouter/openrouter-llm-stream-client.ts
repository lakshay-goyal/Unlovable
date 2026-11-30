import { systemClock } from '@repo/durable-job-runtime';
import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { serviceConfiguration } from '@repo/utils/config/code-generation-service';

import { PostgresLlmCallLedger } from '../ledger/llm-call-ledger-repository';
import { LlmCallRecorder } from '../ledger/llm-call-recorder';
import { LlmCallFailedError } from '../llm-types';
import { realTimerScheduler } from '../streaming/timer-scheduler';

import { shouldRetryWithFallbackModel } from './llm-model-fallback';
import { OpenRouterHttpStream } from './openrouter-http-stream';

import type {
  LlmChatMessage,
  LlmChatRequest,
  LlmChatResult,
  LlmStreamClient,
  LlmStreamHandlers,
} from '@repo/shared-types/code-generation-worker/features/llm/llm-types';
import type {
  AttemptKind,
  CallProgress,
  OpenRouterLlmStreamClientDependencies,
  StreamOutcome,
} from '@repo/shared-types/code-generation-worker/features/llm/openrouter/openrouter-llm-stream-client';
import type { TimerHandle } from '@repo/shared-types/code-generation-worker/features/llm/streaming/timer-scheduler';

export class OpenRouterLlmStreamClient implements LlmStreamClient {
  private readonly recorder: LlmCallRecorder;
  private readonly httpStream: OpenRouterHttpStream;
  private readonly log: typeof logGenerationPipelineEvent;
  constructor(private readonly dependencies: OpenRouterLlmStreamClientDependencies) {
    this.recorder = new LlmCallRecorder(dependencies);
    this.httpStream = new OpenRouterHttpStream(dependencies);
    this.log = dependencies.log ?? logGenerationPipelineEvent;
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
      await this.recorder.recordFailedCall(request, progress, error);
      throw error;
    } finally {
      // Step 5: never leave the total timer pending.
      this.dependencies.timerScheduler.clearTimer(totalTimer);
    }

    // Step 6: success.
    return this.recorder.recordSucceededCall(request, progress);
  }

  private async failBecauseApiKeyIsMissing(request: LlmChatRequest): Promise<never> {
    const error = new LlmCallFailedError(
      'missing_api_key',
      'OPENROUTER_API_KEY is required to call the model.'
    );
    const progress = this.createCallProgress(request);
    await this.recorder.recordFailedCall(request, progress, error);
    throw error;
  }

  private createCallProgress(request: LlmChatRequest): CallProgress {
    return {
      callStartedAtMs: this.dependencies.clock.now().getTime(),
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
      const outcome = await this.httpStream.streamOneHttpRequest(
        request,
        handlers,
        progress,
        apiKey,
        {
          attempt,
          messages,
        }
      );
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
}
export const CONTINUATION_PROMPT =
  'Continue exactly where you stopped. Do not repeat anything you already wrote. Start with the next action.';
/** Keeps text up to the end of the last copy of the tag; '' when the tag never appears. */
function cutTextAfterLastBoundaryTag(text: string, boundaryTag: string): string {
  const lastIndex = text.lastIndexOf(boundaryTag);
  if (lastIndex === -1) return '';
  return text.slice(0, lastIndex + boundaryTag.length);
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

export type { OpenRouterLlmStreamClientDependencies } from '@repo/shared-types/code-generation-worker/features/llm/openrouter/openrouter-llm-stream-client';
export { OPENROUTER_CHAT_COMPLETIONS_URL } from '@repo/utils/constants/services/code-generation-worker';
