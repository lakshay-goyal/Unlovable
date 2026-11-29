import type {
  LlmChatRequest,
  LlmChatResult,
  LlmStreamClient,
  LlmStreamHandlers,
} from '@repo/shared-types/code-generation-worker/features/llm/llm-types';

type ScriptedReply =
  | { kind: 'result'; result: Partial<LlmChatResult> & { text: string } }
  | {
      kind: 'error';
      error: Error;
    };

/** LLM client that replays scripted replies in order, streaming text in fixed-size deltas. */
export class FakeLlmStreamClient implements LlmStreamClient {
  readonly requests: LlmChatRequest[] = [];
  private readonly replies: ScriptedReply[] = [];

  constructor(private readonly deltaSize = 16) {}

  scriptResult(result: Partial<LlmChatResult> & { text: string }): this {
    this.replies.push({ kind: 'result', result });
    return this;
  }

  scriptError(error: Error): this {
    this.replies.push({ kind: 'error', error });
    return this;
  }

  async streamChatCompletion(
    request: LlmChatRequest,
    handlers?: LlmStreamHandlers
  ): Promise<LlmChatResult> {
    this.requests.push(request);
    const reply = this.replies.shift();
    if (!reply) throw new Error('FakeLlmStreamClient has no scripted reply left.');
    if (reply.kind === 'error') throw reply.error;

    const { text } = reply.result;
    let chunkIndex = 0;
    for (let offset = 0; offset < text.length; offset += this.deltaSize) {
      await handlers?.onTextDelta?.(text.slice(offset, offset + this.deltaSize), chunkIndex);
      chunkIndex += 1;
    }

    return {
      finishReason: 'stop',
      modelUsed: request.model,
      inputTokens: null,
      outputTokens: null,
      latencyMs: 0,
      timeToFirstTokenMs: null,
      continuationCount: 0,
      ...reply.result,
    };
  }
}
