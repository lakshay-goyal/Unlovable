import { afterEach, describe, expect, test } from 'bun:test';

import type { DesignInput } from '@repo/shared-types/plan-generation-worker/features/plans/design-plan-generation/design-document-generator';

// `config.ts` reads env at import time and ChatOpenRouter refuses to build without a key, so give
// the tests a placeholder key before the module is loaded. `fetch` is replaced, so nothing leaves.
process.env.OPENROUTER_API_KEY ??= 'test-openrouter-key';

const { streamDesignDocument } =
  await import('plan-generation-worker/src/features/plans/design-plan-generation/design-document-generator.ts');
const { LlmFinishReasonError } =
  await import('plan-generation-worker/src/features/plans/prompt-analysis/model-response-completion-checks.ts');

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

const designInput: DesignInput = {
  meaning: {
    intent: 'Build a todo app',
    conciseSummary: 'A todo app',
    enhancedPrompt: 'Build a todo app with lists',
    targetAudience: 'People who keep lists',
    requestedOutcome: 'A working todo app',
    constraints: [],
    assumptions: [],
    missingContext: [],
  },
  techStack: 'reactjs',
  mode: 'plan',
  components: [],
};

/** Replaces `fetch` with a fake OpenRouter stream of `deltas` ending in `finishReason`. */
function answerWithStream(deltas: string[], finishReason: string | null): void {
  const chunk = (delta: Record<string, string>, reason: string | null) => ({
    id: 'chatcmpl-test',
    object: 'chat.completion.chunk',
    created: 0,
    model: 'test/model',
    choices: [{ index: 0, delta, finish_reason: reason }],
  });
  const events = [
    ...deltas.map((content) => chunk({ role: 'assistant', content }, null)),
    chunk({}, finishReason),
  ];
  const body = `${events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')}data: [DONE]\n\n`;
  globalThis.fetch = (async () =>
    new Response(body, {
      headers: { 'Content-Type': 'text/event-stream' },
    })) as unknown as typeof fetch;
}

describe('streamDesignDocument finish reasons', () => {
  test('a design document that ends with stop is returned trimmed', async () => {
    answerWithStream(['# Design\n', 'Use React. '], 'stop');

    await expect(streamDesignDocument(designInput)).resolves.toBe('# Design\nUse React.');
  });

  test('a design document cut off by the token limit fails instead of saving half a plan', async () => {
    answerWithStream(['# Design\n', 'Use Re'], 'length');
    const deltas: string[] = [];

    const generation = streamDesignDocument(designInput, (delta) => {
      deltas.push(delta);
    });

    await expect(generation).rejects.toBeInstanceOf(LlmFinishReasonError);
    expect(deltas.join('')).toBe('# Design\nUse Re');
  });

  test('a design document stream with no finish reason fails', async () => {
    answerWithStream(['# Design\n'], null);

    await expect(streamDesignDocument(designInput)).rejects.toThrow(/without a finish reason/);
  });
});

describe('buildDesignSystemPrompt', () => {
  test.each(['nextjs', 'reactjs'] as const)(
    'asks for a product-specific art direction and a real brand palette (%s)',
    async (techStack) => {
      const { buildDesignSystemPrompt } =
        await import('plan-generation-worker/src/features/plans/design-plan-generation/design-document-generator.ts');
      const prompt = buildDesignSystemPrompt(techStack);

      expect(prompt).toContain('## Art Direction');
      expect(prompt).toContain('must be a real brand color, not black or grey');
      expect(prompt).toContain('Google Fonts');
    }
  );

  test('asks for adaptation notes instead of re-emitting library source, which the build step already gets', async () => {
    const { buildDesignSystemPrompt } =
      await import('plan-generation-worker/src/features/plans/design-plan-generation/design-document-generator.ts');
    const prompt = buildDesignSystemPrompt('nextjs');

    expect(prompt).toContain('## Component Adaptation');
    expect(prompt).toContain('do NOT copy their code into this');
    expect(prompt).not.toContain('## Component Code');
  });

  test('asks for the sections the retrieved set does not cover', async () => {
    const { buildDesignSystemPrompt } =
      await import('plan-generation-worker/src/features/plans/design-plan-generation/design-document-generator.ts');

    expect(buildDesignSystemPrompt('nextjs')).toContain('Specify the\nmissing sections anyway');
  });
});
