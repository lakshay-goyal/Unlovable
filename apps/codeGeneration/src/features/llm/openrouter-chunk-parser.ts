import type { LlmFinishReason } from './llm-types';

export type OpenRouterUsage = {
  inputTokens: number | null;
  outputTokens: number | null;
  costUsd: number | null;
};

export type ParsedOpenRouterLine =
  | { kind: 'ignore' } // blank line, "event:" line, ": comment"
  | { kind: 'done' } // data: [DONE]
  | { kind: 'malformed' } // data: <not JSON>
  | { kind: 'provider_error'; message: string }
  | {
      kind: 'chunk';
      textDelta: string;
      finishReason: string | null;
      usage: OpenRouterUsage | null;
    };

const DEFAULT_PROVIDER_ERROR_MESSAGE = 'The model provider returned an error.';

type OpenRouterChunkPayload = {
  error?: { message?: unknown } | null;
  choices?: Array<{ delta?: { content?: unknown }; finish_reason?: unknown }>;
  usage?: { prompt_tokens?: unknown; completion_tokens?: unknown; cost?: unknown } | null;
};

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

  // Step 3: JSON that does not parse is malformed, never a crash.
  let payload: OpenRouterChunkPayload;
  try {
    payload = JSON.parse(payloadText) as OpenRouterChunkPayload;
  } catch {
    return { kind: 'malformed' };
  }
  if (payload === null || typeof payload !== 'object') return { kind: 'malformed' };

  // Step 4: an error object anywhere in the stream.
  if (payload.error) {
    const message = payload.error.message;
    return {
      kind: 'provider_error',
      message:
        typeof message === 'string' && message !== '' ? message : DEFAULT_PROVIDER_ERROR_MESSAGE,
    };
  }

  // Step 5: a normal chunk.
  const firstChoice = Array.isArray(payload.choices) ? payload.choices[0] : undefined;
  const content = firstChoice?.delta?.content;
  const finishReason = firstChoice?.finish_reason;
  return {
    kind: 'chunk',
    textDelta: typeof content === 'string' ? content : '',
    finishReason: typeof finishReason === 'string' ? finishReason : null,
    usage: readUsage(payload.usage),
  };
}

function readUsage(usage: OpenRouterChunkPayload['usage']): OpenRouterUsage | null {
  if (!usage || typeof usage !== 'object') return null;
  return {
    inputTokens: numberOrNull(usage.prompt_tokens),
    outputTokens: numberOrNull(usage.completion_tokens),
    costUsd: numberOrNull(usage.cost),
  };
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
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
