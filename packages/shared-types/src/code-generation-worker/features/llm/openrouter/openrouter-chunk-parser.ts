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
