// LLM call contracts shared by the create, edit and repair workers (feature 001-architecture-revamp).
export type LlmChatMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};

export type LlmCallPurpose =
  | 'create'
  | 'edit'
  | 'repair'
  | 'edit_self_correct'
  | 'edit_file_rewrite';

export type LlmChatRequest = {
  purpose: LlmCallPurpose;
  promptVersion: string;
  model: string;
  fallbackModel: string | null;
  messages: LlmChatMessage[];
  temperature: number;
  maxOutputTokens: number | null;
  turnId: string | null;
  codeGenerationId: string | null;
  /** When the reply is cut off by the length limit, keep text up to the last copy of this tag and ask the model to continue. null = no continuation. */
  continuationBoundaryTag: string | null;
};

export type LlmFinishReason = 'stop' | 'length' | 'content_filter' | 'error' | 'unknown';

export type LlmChatResult = {
  text: string;
  finishReason: LlmFinishReason;
  modelUsed: string;
  inputTokens: number | null;
  outputTokens: number | null;
  latencyMs: number;
  timeToFirstTokenMs: number | null;
  continuationCount: number;
};

export type LlmStreamHandlers = {
  onTextDelta?(delta: string, chunkIndex: number): Promise<void>;
};

export type LlmFailureReason =
  | 'idle_timeout'
  | 'total_timeout'
  | 'provider_error'
  | 'truncated'
  | 'empty_response'
  | 'content_filtered'
  | 'missing_api_key';

export interface LlmStreamClient {
  streamChatCompletion(
    request: LlmChatRequest,
    handlers?: LlmStreamHandlers
  ): Promise<LlmChatResult>;
}

export class LlmCallFailedError extends Error {
  constructor(
    public readonly reason: LlmFailureReason,
    message: string
  ) {
    super(message);
    this.name = 'LlmCallFailedError';
  }
}
