import { afterEach, describe, expect, test } from 'bun:test';

import { meaningSchema } from '@repo/validation-schemas';

import longPromptMeaningReply from './__fixtures__/long-prompt-meaning-reply.json';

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

/**
 * Replaces `fetch` with a fake OpenRouter answering successive chat completions with `replies`
 * (the last one repeats). Returns a counter of the calls made.
 */
function answerWith(...replies: string[]): { calls: number } {
  const counter = { calls: 0 };
  globalThis.fetch = (async () => {
    const content = replies[Math.min(counter.calls, replies.length - 1)] ?? '';
    counter.calls += 1;
    return Response.json({
      id: 'chatcmpl-test',
      object: 'chat.completion',
      created: 0,
      model: 'test/model',
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    });
  }) as unknown as typeof fetch;
  return counter;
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

  test('a long prompt whose reply lists more than 8 constraints is trimmed instead of failing', async () => {
    const counter = answerWith(JSON.stringify(longPromptMeaningReply));

    const meaning = await buildQueryMeaningFromEnhancedPrompt(state, 'A bakery brief.');

    expect(counter.calls).toBe(1);
    expect(meaningSchema.safeParse(meaning).success).toBe(true);
    expect(meaning.constraints).toHaveLength(8);
    expect(meaning.constraints[0]).toBe('Use a warm cream and chocolate-brown palette');
    expect(meaning.intent.length).toBeLessThanOrEqual(160);
    expect(meaning.intent.endsWith('…')).toBe(true);
    // A single string becomes a one-item list; empty and non-string items are dropped.
    expect(meaning.assumptions).toEqual(['Frontend only with seed data for the menu']);
    expect(meaning.missingContext).toEqual(['Exact address', 'Real product photos']);
  });

  test('an unreadable first reply is repaired by a second request', async () => {
    const counter = answerWith(
      'Sure! Here is the metadata you asked for.',
      JSON.stringify(meaningReply)
    );

    const meaning = await buildQueryMeaningFromEnhancedPrompt(state, 'A yoga brief.');

    expect(counter.calls).toBe(2);
    expect(meaning).toEqual({ ...meaningReply, enhancedPrompt: 'A yoga brief.' });
  });

  test('two unreadable replies fall back to metadata built from the request instead of failing the plan', async () => {
    const counter = answerWith(JSON.stringify({ intent: '' }), 'not json at all');

    const meaning = await buildQueryMeaningFromEnhancedPrompt(state, 'A yoga brief.');

    expect(counter.calls).toBe(2);
    expect(meaning).toEqual({
      intent: state.query,
      conciseSummary: state.query,
      targetAudience: 'People who will use this product',
      requestedOutcome: state.query,
      constraints: [],
      assumptions: [],
      missingContext: [],
      enhancedPrompt: 'A yoga brief.',
    });
  });

  test('an enhanced prompt longer than the stored limit is cut, keeping its paragraph breaks', async () => {
    answerWith(JSON.stringify(meaningReply));
    const enhancedPrompt = `Product: a yoga site.\n\n${'Pages and sections: classes. '.repeat(200)}`;

    const meaning = await buildQueryMeaningFromEnhancedPrompt(state, enhancedPrompt);

    expect(meaning.enhancedPrompt.length).toBeLessThanOrEqual(4_000);
    expect(meaning.enhancedPrompt.startsWith('Product: a yoga site.\n\n')).toBe(true);
  });
});
