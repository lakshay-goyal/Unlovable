import type { LlmCallFailedError } from '../llm-types';

/**
 * The fallback model is tried only when the first model failed with a provider error or an idle
 * timeout before any text arrived (callers already forwarded deltas), and only when it is a
 * different model.
 */
export function shouldRetryWithFallbackModel(input: {
  error: LlmCallFailedError;
  hasReceivedFirstTextDelta: boolean;
  currentModel: string;
  fallbackModel: string | null;
}): boolean {
  if (input.hasReceivedFirstTextDelta) return false;
  if (input.fallbackModel === null) return false;
  if (input.fallbackModel === input.currentModel) return false;
  return input.error.reason === 'provider_error' || input.error.reason === 'idle_timeout';
}
