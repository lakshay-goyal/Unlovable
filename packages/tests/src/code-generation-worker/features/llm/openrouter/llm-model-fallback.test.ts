import { describe, expect, test } from 'bun:test';
import { LlmCallFailedError } from 'code-generation-worker/src/features/llm/llm-types.ts';
import { shouldRetryWithFallbackModel } from 'code-generation-worker/src/features/llm/openrouter/llm-model-fallback.ts';

import type { LlmFailureReason } from '@repo/shared-types/code-generation-worker/features/llm/llm-types';

const primaryModel = 'moonshotai/kimi-k2.5';
const fallbackModel = 'anthropic/claude-sonnet-5-5';

function failure(reason: LlmFailureReason): LlmCallFailedError {
  return new LlmCallFailedError(reason, `The call failed with ${reason}.`);
}

describe('shouldRetryWithFallbackModel', () => {
  // TP05 (R11)
  test('TP05 provider errors and idle timeouts before any text retry on a different fallback model', () => {
    for (const reason of ['provider_error', 'idle_timeout'] as const) {
      expect(
        shouldRetryWithFallbackModel({
          error: failure(reason),
          hasReceivedFirstTextDelta: false,
          currentModel: primaryModel,
          fallbackModel,
        })
      ).toBe(true);
    }
  });

  // TP05 (R11, E5)
  test('TP05 no retry once text has already been streamed', () => {
    expect(
      shouldRetryWithFallbackModel({
        error: failure('provider_error'),
        hasReceivedFirstTextDelta: true,
        currentModel: primaryModel,
        fallbackModel,
      })
    ).toBe(false);
  });

  // TP05 (R11, E6)
  test('TP05 no retry when the fallback model is missing or equals the current model', () => {
    expect(
      shouldRetryWithFallbackModel({
        error: failure('provider_error'),
        hasReceivedFirstTextDelta: false,
        currentModel: primaryModel,
        fallbackModel: null,
      })
    ).toBe(false);
    expect(
      shouldRetryWithFallbackModel({
        error: failure('idle_timeout'),
        hasReceivedFirstTextDelta: false,
        currentModel: primaryModel,
        fallbackModel: primaryModel,
      })
    ).toBe(false);
  });

  // TP05 (R11, Q1)
  test('TP05 every other failure reason never retries, total_timeout included', () => {
    const nonRetryableReasons: LlmFailureReason[] = [
      'total_timeout',
      'truncated',
      'empty_response',
      'content_filtered',
      'missing_api_key',
    ];
    for (const reason of nonRetryableReasons) {
      expect(
        shouldRetryWithFallbackModel({
          error: failure(reason),
          hasReceivedFirstTextDelta: false,
          currentModel: primaryModel,
          fallbackModel,
        })
      ).toBe(false);
    }
  });
});
