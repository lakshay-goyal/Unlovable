import { afterEach, describe, expect, test } from 'bun:test';

import type { EnhancedPromptState } from '@repo/shared-types/plan-generation-worker/features/plans/prompt-analysis/plan-prompt-analysis-state';

// `config.ts` reads env at import time and ChatOpenRouter refuses to build without a key, so give
// the tests a placeholder key before the module is loaded. `fetch` is replaced, so nothing leaves.
process.env.OPENROUTER_API_KEY ??= 'test-openrouter-key';

const { buildQueryMeaningFromEnhancedPrompt } =
  await import('plan-generation-worker/src/features/plans/prompt-analysis/plan-prompt-meaning-extractor.ts');

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

const state: EnhancedPromptState = {
  query: 'Build a booking site for a yoga studio',
  techStack: 'reactjs',
  mode: 'plan',
  validation: undefined,
};

const meaningReply = {
  intent: 'Build a yoga studio booking site',
  conciseSummary: 'A booking site for a yoga studio.',
  targetAudience: 'Yoga students',
  requestedOutcome: 'A site where students book classes',
  constraints: [],
  assumptions: [],
  missingContext: [],
};

/** Replaces `fetch` with a fake OpenRouter answering every chat completion with `content`. */
function answerWith(content: string): void {
  globalThis.fetch = (async () =>
    Response.json({
      id: 'chatcmpl-test',
      object: 'chat.completion',
      created: 0,
      model: 'test/model',
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    })) as unknown as typeof fetch;
}

describe('buildQueryMeaningFromEnhancedPrompt', () => {
  test('a long enhanced prompt within the model token cap still produces a meaning', async () => {
    // 600 tokens is about 2,400 characters; the old 1,500-character limit failed the plan here.
    const enhancedPrompt =
      `Build a calm, welcoming booking site for a yoga studio. ${'Show classes, teachers and prices clearly. '.repeat(40)}`.trim();
    expect(enhancedPrompt.length).toBeGreaterThan(1_600);
    answerWith(JSON.stringify(meaningReply));

    const meaning = await buildQueryMeaningFromEnhancedPrompt(state, enhancedPrompt);

    expect(meaning).toEqual({ ...meaningReply, enhancedPrompt });
  });
});
