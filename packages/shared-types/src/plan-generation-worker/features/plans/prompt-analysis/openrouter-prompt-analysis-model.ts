import type { ChatOpenRouter } from '@langchain/openrouter';

export type QueryModelCallOptions = Parameters<ChatOpenRouter['invoke']>[1];

/** An OpenRouter call that got no (complete) answer within its timeout. */
export class LlmRequestTimeoutError extends Error {
  constructor(readonly timeoutMs: number) {
    super(`OpenRouter request aborted: no answer within the ${timeoutMs} ms timeout.`);
    this.name = 'LlmRequestTimeoutError';
  }
}
