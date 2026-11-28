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

export type OpenRouterChunkPayload = {
  error?: { message?: unknown } | null;
  choices?: Array<{ delta?: { content?: unknown }; finish_reason?: unknown }>;
  usage?: { prompt_tokens?: unknown; completion_tokens?: unknown; cost?: unknown } | null;
};
