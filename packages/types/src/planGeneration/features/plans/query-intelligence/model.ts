import type { ChatOpenRouter } from '@langchain/openrouter';

export type QueryModelCallOptions = Parameters<ChatOpenRouter['invoke']>[1];
