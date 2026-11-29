export class LlmFinishReasonError extends Error {
  constructor(readonly finishReason: string | null) {
    super(describeFinishReason(finishReason));
    this.name = 'LlmFinishReasonError';
  }
}

export function describeFinishReason(finishReason: string | null): string {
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
