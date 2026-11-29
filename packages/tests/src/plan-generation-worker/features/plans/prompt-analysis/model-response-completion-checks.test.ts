import { describe, expect, test } from 'bun:test';
import {
  assertNormalFinishReason,
  LlmFinishReasonError,
  readFinishReason,
} from 'plan-generation-worker/src/features/plans/prompt-analysis/model-response-completion-checks.ts';

describe('readFinishReason', () => {
  test('returns the finish reason from response metadata', () => {
    expect(readFinishReason({ response_metadata: { finish_reason: 'stop' } })).toBe('stop');
  });

  test('returns null when the metadata has no usable finish reason', () => {
    expect(readFinishReason({ response_metadata: {} })).toBeNull();
    expect(readFinishReason({ response_metadata: { finish_reason: '' } })).toBeNull();
    expect(readFinishReason({ response_metadata: { finish_reason: 42 } })).toBeNull();
  });
});

describe('assertNormalFinishReason', () => {
  test('accepts stop and tool_calls', () => {
    expect(() => assertNormalFinishReason('stop')).not.toThrow();
    expect(() => assertNormalFinishReason('tool_calls')).not.toThrow();
  });

  test.each([
    ['length', /max token limit/],
    ['content_filter', /blocked this reply/],
    ['error', /finish reason "error"/],
    ['something_new', /finish reason "something_new"/],
  ])('rejects %s with a typed error', (finishReason, message) => {
    let thrown: unknown;
    try {
      assertNormalFinishReason(finishReason);
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(LlmFinishReasonError);
    expect((thrown as InstanceType<typeof LlmFinishReasonError>).finishReason).toBe(finishReason);
    expect((thrown as Error).message).toMatch(message);
  });

  test('rejects a missing finish reason', () => {
    expect(() => assertNormalFinishReason(null)).toThrow(/without a finish reason/);
  });
});
