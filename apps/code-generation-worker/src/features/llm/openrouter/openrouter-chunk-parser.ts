import { DEFAULT_PROVIDER_ERROR_MESSAGE } from '@repo/utils/constants/services/code-generation-worker';
import { openRouterStreamChunkSchema, type OpenRouterStreamChunk } from '@repo/validation-schemas';

import type { LlmFinishReason } from '@repo/shared-types/code-generation-worker/features/llm/llm-types';
import type {
  OpenRouterUsage,
  ParsedOpenRouterLine,
} from '@repo/shared-types/code-generation-worker/features/llm/openrouter/openrouter-chunk-parser';

/** Turns one SSE line from OpenRouter into what the client should do with it. */
export function parseOpenRouterStreamLine(line: string): ParsedOpenRouterLine {
  // Step 1: blank lines, comments and non-data lines carry nothing.
  const trimmedLine = line.trim();
  if (trimmedLine === '' || trimmedLine.startsWith(':') || !trimmedLine.startsWith('data:')) {
    return { kind: 'ignore' };
  }

  // Step 2: the end marker.
  const payloadText = trimmedLine.slice('data:'.length).trim();
  if (payloadText === '[DONE]') return { kind: 'done' };

  // Step 3: JSON that does not parse, or is not a chunk object, is malformed, never a crash.
  let rawPayload: unknown;
  try {
    rawPayload = JSON.parse(payloadText);
  } catch {
    return { kind: 'malformed' };
  }
  const parsedPayload = openRouterStreamChunkSchema.safeParse(rawPayload);
  if (!parsedPayload.success) return { kind: 'malformed' };
  const payload = parsedPayload.data;

  // Step 4: an error object anywhere in the stream.
  if (payload.error) {
    const message = payload.error.message;
    return {
      kind: 'provider_error',
      message: message ? message : DEFAULT_PROVIDER_ERROR_MESSAGE,
    };
  }

  // Step 5: a normal chunk.
  const firstChoice = payload.choices?.[0];
  return {
    kind: 'chunk',
    textDelta: firstChoice?.delta?.content ?? '',
    finishReason: firstChoice?.finish_reason ?? null,
    usage: readUsage(payload.usage),
  };
}

function readUsage(usage: OpenRouterStreamChunk['usage']): OpenRouterUsage | null {
  if (!usage) return null;
  return {
    inputTokens: usage.prompt_tokens ?? null,
    outputTokens: usage.completion_tokens ?? null,
    costUsd: usage.cost ?? null,
  };
}

/** 'stop', 'length', 'content_filter' and 'error' map to themselves; any other string is 'unknown'. */
export function mapOpenRouterFinishReason(rawFinishReason: string | null): LlmFinishReason | null {
  if (rawFinishReason === null) return null;
  if (rawFinishReason === 'stop') return 'stop';
  if (rawFinishReason === 'length') return 'length';
  if (rawFinishReason === 'content_filter') return 'content_filter';
  if (rawFinishReason === 'error') return 'error';
  return 'unknown';
}
