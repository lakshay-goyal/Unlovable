// Built by spec 05 of feature 001-architecture-revamp. Returns a placeholder so modules that
// create the client at import time still load.
import { NotImplementedYetError } from '@repo/types';

import type { LlmStreamClient } from './llm-types';

export function createOpenRouterLlmStreamClient(): LlmStreamClient {
  return {
    streamChatCompletion: async () => {
      throw new NotImplementedYetError('LlmStreamClient.streamChatCompletion', 'spec 05');
    },
  };
}
