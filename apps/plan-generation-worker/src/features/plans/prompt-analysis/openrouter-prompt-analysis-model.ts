import { IterableReadableStream } from '@langchain/core/utils/stream';
import { ChatOpenRouter } from '@langchain/openrouter';

import { LlmRequestTimeoutError } from '@repo/shared-types/plan-generation-worker/features/plans/prompt-analysis/openrouter-prompt-analysis-model';
import {
  MAX_QUERY_CHARACTERS,
  OPENROUTER_API_KEY,
  OPENROUTER_SITE_NAME,
  OPENROUTER_SITE_URL,
  QUERY_MODEL,
  QUERY_MODEL_MAX_TOKENS,
  QUERY_MODEL_TIMEOUT_MS,
} from '@repo/utils/config/plan-generation';

import { assertNormalFinishReason, readFinishReason } from './model-response-completion-checks';

import type { BaseLanguageModelInput } from '@langchain/core/language_models/base';
import type { AIMessageChunk } from '@langchain/core/messages';
import type { QueryModelCallOptions } from '@repo/shared-types/plan-generation-worker/features/plans/prompt-analysis/openrouter-prompt-analysis-model';

/** The abort raised by LangChain's `timeout` only says "The operation timed out."; name the cause. */
function describeTimeout(error: unknown, timeoutMs: number): unknown {
  if (error instanceof Error && error.name === 'TimeoutError') {
    return new LlmRequestTimeoutError(timeoutMs);
  }
  return error;
}

/** True for an OpenRouter call that ran out of time (named by this module or a raw abort). */
export function isLlmTimeoutError(error: unknown): boolean {
  return (
    error instanceof LlmRequestTimeoutError ||
    (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError'))
  );
}

/**
 * ChatOpenRouter has no timeout field of its own, but every LangChain call accepts a `timeout`
 * option. This subclass adds that option to `invoke` and `stream` when the caller left it out.
 * It is a subclass (not `withConfig`) so `withStructuredOutput` keeps working and every existing
 * call site gets the timeout without being edited: structured output calls `invoke` underneath.
 */
export class OpenRouterChatModelWithRequestTimeout extends ChatOpenRouter {
  constructor(
    fields: ConstructorParameters<typeof ChatOpenRouter>[0],
    private readonly defaultTimeoutMs: number
  ) {
    super(fields);
  }

  override async invoke(
    input: BaseLanguageModelInput,
    options?: QueryModelCallOptions
  ): Promise<AIMessageChunk> {
    const timeout = options?.timeout ?? this.defaultTimeoutMs;
    let message: AIMessageChunk;
    try {
      message = await super.invoke(input, { ...options, timeout });
    } catch (error) {
      throw describeTimeout(error, timeout);
    }
    // A cut-off or filtered reply is a failure, never a partial answer to parse.
    assertNormalFinishReason(readFinishReason(message));
    return message;
  }

  override async stream(
    input: BaseLanguageModelInput,
    options?: QueryModelCallOptions
  ): Promise<IterableReadableStream<AIMessageChunk>> {
    const timeout = options?.timeout ?? this.defaultTimeoutMs;
    let chunks: IterableReadableStream<AIMessageChunk>;
    try {
      chunks = await super.stream(input, { ...options, timeout });
    } catch (error) {
      throw describeTimeout(error, timeout);
    }
    async function* chunksWithChecks(): AsyncGenerator<AIMessageChunk> {
      let finishReason: string | null = null;
      try {
        for await (const chunk of chunks) {
          finishReason = readFinishReason(chunk) ?? finishReason;
          yield chunk;
        }
      } catch (error) {
        throw describeTimeout(error, timeout);
      }
      // Only the last chunk carries the finish reason; check it once the stream ends.
      assertNormalFinishReason(finishReason);
    }
    return IterableReadableStream.fromAsyncGenerator(chunksWithChecks());
  }
}

/**
 * Build a configured OpenRouter chat model for query intelligence calls (aborted after 30 s).
 * `maxTokens` defaults to {@link QUERY_MODEL_MAX_TOKENS}; the enhanced-prompt stream passes its own.
 */
export function createQueryModel(
  maxTokens: number = QUERY_MODEL_MAX_TOKENS
): OpenRouterChatModelWithRequestTimeout {
  return new OpenRouterChatModelWithRequestTimeout(
    {
      model: QUERY_MODEL,
      apiKey: OPENROUTER_API_KEY,
      temperature: 0,
      maxTokens,
      siteName: OPENROUTER_SITE_NAME,
      siteUrl: OPENROUTER_SITE_URL,
      appCategories: ['programming-app'],
      streamUsage: false,
      // LangChain's own retry would multiply the wait; retries belong to the durable queue.
      maxRetries: 1,
    },
    QUERY_MODEL_TIMEOUT_MS
  );
}

/** Throw if OpenRouter credentials are missing before making a request. */
export function assertOpenRouterConfigured() {
  if (!OPENROUTER_API_KEY) {
    throw new Error('OPENROUTER_API_KEY is required for query validation.');
  }
}

/** Throw if the prompt exceeds the configured character budget. */
export function assertQuerySize(query: string) {
  if (query.length > MAX_QUERY_CHARACTERS) {
    throw new Error(
      `Prompt is too long for query validation. Limit it to ${MAX_QUERY_CHARACTERS} characters.`
    );
  }
}

/** Flatten a LangChain message's content (string or content parts) to plain text. */
export function extractTextFromModelMessage(message: unknown) {
  if (message && typeof message === 'object' && 'content' in message) {
    const content = message.content;

    if (typeof content === 'string') {
      return content;
    }

    if (Array.isArray(content)) {
      return content
        .map((part) => {
          if (typeof part === 'string') {
            return part;
          }

          if (
            part &&
            typeof part === 'object' &&
            'text' in part &&
            typeof (part as { text: unknown }).text === 'string'
          ) {
            return (part as { text: string }).text;
          }

          return '';
        })
        .join('');
    }
  }

  return '';
}

/** Extract and parse the first JSON object found in a text blob. */
export function parseJsonObject(text: string) {
  const trimmed = text.trim();
  const jsonMatch = trimmed.match(/\{[\s\S]*\}/);

  if (!jsonMatch) {
    throw new Error('LLM did not return a JSON object.');
  }

  return JSON.parse(jsonMatch[0]) as unknown;
}
