import { afterEach, describe, expect, test } from 'bun:test';

import type { QueryMeaning } from '@repo/shared-types';

// `config.ts` reads env at import time and ChatOpenRouter refuses to build without a key, so give
// the tests a placeholder key before the module is loaded. `fetch` is replaced, so nothing leaves.
process.env.OPENROUTER_API_KEY ??= 'test-openrouter-key';

const { buildDesignPlan } =
  await import('plan-generation-worker/src/features/plans/design-plan-generation/index.ts');
const { LlmFinishReasonError } =
  await import('plan-generation-worker/src/features/plans/prompt-analysis/model-response-completion-checks.ts');

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

const meaning: QueryMeaning = {
  intent: 'Build a todo app',
  conciseSummary: 'A todo app',
  enhancedPrompt: 'Build a todo app with lists',
  targetAudience: 'People who keep lists',
  requestedOutcome: 'A working todo app',
  constraints: [],
  assumptions: [],
  missingContext: [],
};

/**
 * Fake OpenRouter: chat completions stream `deltas` ending in `finishReason` (or answer
 * `chatStatus`); every other request (embeddings for retrieval) fails, which retrieval tolerates.
 */
function answerDesignWith(input: {
  deltas?: string[];
  finishReason?: string;
  chatStatus?: number;
}) {
  globalThis.fetch = (async (request: string | URL | Request) => {
    const url = request instanceof Request ? request.url : String(request);
    if (!url.includes('/chat/completions')) return new Response('not here', { status: 503 });
    if (input.chatStatus) {
      return Response.json({ error: { message: 'bad request' } }, { status: input.chatStatus });
    }
    const chunk = (delta: Record<string, string>, reason: string | null) => ({
      id: 'chatcmpl-test',
      object: 'chat.completion.chunk',
      created: 0,
      model: 'test/model',
      choices: [{ index: 0, delta, finish_reason: reason }],
    });
    const events = [
      ...(input.deltas ?? []).map((content) => chunk({ role: 'assistant', content }, null)),
      chunk({}, input.finishReason ?? 'stop'),
    ];
    const body = `${events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')}data: [DONE]\n\n`;
    return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } });
  }) as unknown as typeof fetch;
}

describe('buildDesignPlan design document failures', () => {
  test('a design document cut off by the token limit fails the plan instead of saving a fallback', async () => {
    answerDesignWith({ deltas: ['# Design\n', 'Use Re'], finishReason: 'length' });

    await expect(
      buildDesignPlan({ meaning, techStack: 'reactjs', mode: 'plan' })
    ).rejects.toBeInstanceOf(LlmFinishReasonError);
  });

  test('a design model that answers with an error still completes the plan with the fallback design', async () => {
    answerDesignWith({ chatStatus: 400 });

    const plan = await buildDesignPlan({ meaning, techStack: 'reactjs', mode: 'plan' });

    expect(plan.designMarkdown?.length ?? 0).toBeGreaterThan(0);
  });

  test('a complete design document is used as the plan design', async () => {
    answerDesignWith({ deltas: ['# Design\n', 'Use React.'], finishReason: 'stop' });

    const plan = await buildDesignPlan({ meaning, techStack: 'reactjs', mode: 'plan' });

    expect(plan.designMarkdown).toBe('# Design\nUse React.');
  });
});
