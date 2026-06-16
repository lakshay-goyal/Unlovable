import { ChatOpenRouter } from '@langchain/openrouter';

import {
  MAX_QUERY_CHARACTERS,
  OPENROUTER_API_KEY,
  OPENROUTER_SITE_NAME,
  OPENROUTER_SITE_URL,
  QUERY_MODEL,
} from '../config';

/** Build a configured OpenRouter chat model for query intelligence calls. */
export function createQueryModel() {
  return new ChatOpenRouter({
    model: QUERY_MODEL,
    apiKey: OPENROUTER_API_KEY,
    temperature: 0,
    maxTokens: 600,
    siteName: OPENROUTER_SITE_NAME,
    siteUrl: OPENROUTER_SITE_URL,
    appCategories: ['programming-app'],
    streamUsage: false,
  });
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
export function getMessageText(message: unknown) {
  if (message && typeof message === 'object' && 'content' in message) {
    const content = (message as { content: unknown }).content;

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
