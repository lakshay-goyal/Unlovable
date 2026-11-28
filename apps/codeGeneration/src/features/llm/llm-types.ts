import type { LlmFailureReason } from '@repo/types/codeGeneration/features/llm/llm-types';

export class LlmCallFailedError extends Error {
  constructor(
    public readonly reason: LlmFailureReason,
    message: string
  ) {
    super(message);
    this.name = 'LlmCallFailedError';
  }
}
