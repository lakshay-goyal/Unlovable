import { logGenerationPipelineEvent } from '@repo/service-integrations/plans';
import { DEFAULT_LEDGER_TIMEOUT_MS } from '@repo/utils/constants/services/code-generation-worker';

import { LlmCallFailedError } from '../llm-types';

import type {
  LlmChatRequest,
  LlmChatResult,
} from '@repo/shared-types/code-generation-worker/features/llm/llm-types';
import type {
  CallProgress,
  OpenRouterLlmStreamClientDependencies,
} from '@repo/shared-types/code-generation-worker/features/llm/openrouter/openrouter-llm-stream-client';

export class LlmCallRecorder {
  private readonly log: typeof logGenerationPipelineEvent;
  constructor(private readonly dependencies: OpenRouterLlmStreamClientDependencies) {
    this.log = dependencies.log ?? logGenerationPipelineEvent;
  }

  async recordSucceededCall(
    request: LlmChatRequest,
    progress: CallProgress
  ): Promise<LlmChatResult> {
    const latencyMs = this.dependencies.clock.now().getTime() - progress.callStartedAtMs;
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

  async recordFailedCall(
    request: LlmChatRequest,
    progress: CallProgress,
    error: unknown
  ): Promise<void> {
    const latencyMs = this.dependencies.clock.now().getTime() - progress.callStartedAtMs;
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
}
