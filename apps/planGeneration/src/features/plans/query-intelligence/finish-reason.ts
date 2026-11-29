/**
 * Finish reasons that mean the model ended its reply on purpose. `tool_calls` is how a
 * structured-output call ends when LangChain uses function calling; anything else
 * (`length`, `content_filter`, `error`, a missing reason) means the reply is unusable.
 */
const NORMAL_FINISH_REASONS: ReadonlySet<string> = new Set(['stop', 'tool_calls']);

/** Raised when an OpenRouter reply ended for a reason other than a normal stop. */
export class LlmFinishReasonError extends Error {
  constructor(readonly finishReason: string | null) {
    super(describeFinishReason(finishReason));
    this.name = 'LlmFinishReasonError';
  }
}

function describeFinishReason(finishReason: string | null): string {
  if (finishReason === null) {
    return 'The model reply ended without a finish reason.';
  }
  if (finishReason === 'length') {
    return 'The model reply was cut off by the max token limit (finish reason "length").';
  }
  if (finishReason === 'content_filter') {
    return 'The model provider blocked this reply (finish reason "content_filter").';
  }
  return `The model stopped with finish reason "${finishReason}".`;
}

/** The provider's finish reason from a LangChain message or stream chunk, or null when absent. */
export function readFinishReason(message: { response_metadata?: unknown }): string | null {
  const metadata = message.response_metadata;
  if (typeof metadata !== 'object' || metadata === null || !('finish_reason' in metadata)) {
    return null;
  }
  const finishReason = metadata.finish_reason;
  return typeof finishReason === 'string' && finishReason !== '' ? finishReason : null;
}

/** Throws {@link LlmFinishReasonError} unless the reply ended with a normal stop. */
export function assertNormalFinishReason(finishReason: string | null): void {
  if (finishReason === null || !NORMAL_FINISH_REASONS.has(finishReason)) {
    throw new LlmFinishReasonError(finishReason);
  }
}
