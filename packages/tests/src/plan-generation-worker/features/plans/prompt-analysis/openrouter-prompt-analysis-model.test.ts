import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import { z } from 'zod';

// `config.ts` reads env at import time and ChatOpenRouter refuses to build without a key, so give
// the tests a placeholder key before the model module is loaded. No request ever leaves localhost.
process.env.OPENROUTER_API_KEY ??= 'test-openrouter-key';

const { OpenRouterChatModelWithRequestTimeout, createQueryModel } =
  await import('plan-generation-worker/src/features/plans/prompt-analysis/openrouter-prompt-analysis-model.ts');
const { LlmFinishReasonError } =
  await import('plan-generation-worker/src/features/plans/prompt-analysis/model-response-completion-checks.ts');
const { validateQueryNode } =
  await import('plan-generation-worker/src/features/plans/prompt-analysis/plan-prompt-validation.ts');
const { QUERY_MODEL_TIMEOUT_MS } = await import('@repo/utils/config/plan-generation');

type LocalServer = ReturnType<typeof Bun.serve>;
const openServers: LocalServer[] = [];

afterEach(async () => {
  for (const server of openServers.splice(0)) {
    await server.stop(true);
  }
});

/** A fake OpenRouter that accepts the request and never answers (a stalled provider). */
function startServerThatNeverAnswers(): string {
  const server = Bun.serve({
    port: 0,
    fetch: () => new Promise<Response>(() => undefined),
  });
  openServers.push(server);
  return `http://localhost:${server.port}`;
}

/** A fake OpenRouter that answers every chat completion with `content` after `delayMs`. */
function startServerAnswering(
  content: string,
  delayMs = 0,
  finishReason: string | null = 'stop'
): string {
  const server = Bun.serve({
    port: 0,
    fetch: async () => {
      await Bun.sleep(delayMs);
      return Response.json({
        id: 'chatcmpl-test',
        object: 'chat.completion',
        created: 0,
        model: 'test/model',
        choices: [
          {
            index: 0,
            message: { role: 'assistant', content },
            finish_reason: finishReason,
          },
        ],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      });
    },
  });
  openServers.push(server);
  return `http://localhost:${server.port}`;
}

/** A fake OpenRouter that streams one SSE delta and then goes silent without closing. */
function startServerThatStallsAfterOneChunk(): string {
  const server = Bun.serve({
    port: 0,
    fetch: () => {
      const firstChunk = {
        id: 'chatcmpl-test',
        object: 'chat.completion.chunk',
        created: 0,
        model: 'test/model',
        choices: [
          { index: 0, delta: { role: 'assistant', content: 'Build ' }, finish_reason: null },
        ],
      };
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(firstChunk)}\n\n`));
          // Never close: the provider stalls mid-reply.
        },
      });
      return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } });
    },
  });
  openServers.push(server);
  return `http://localhost:${server.port}`;
}

/** A fake OpenRouter that streams `deltas` and ends the stream with `finishReason`. */
function startServerStreaming(deltas: string[], finishReason: string | null): string {
  const chunk = (delta: Record<string, string>, reason: string | null) => ({
    id: 'chatcmpl-test',
    object: 'chat.completion.chunk',
    created: 0,
    model: 'test/model',
    choices: [{ index: 0, delta, finish_reason: reason }],
  });
  const server = Bun.serve({
    port: 0,
    fetch: () => {
      const events = [
        ...deltas.map((content) => chunk({ role: 'assistant', content }, null)),
        chunk({}, finishReason),
      ];
      const body = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('');
      return new Response(`${body}data: [DONE]\n\n`, {
        headers: { 'Content-Type': 'text/event-stream' },
      });
    },
  });
  openServers.push(server);
  return `http://localhost:${server.port}`;
}

function buildModel(baseURL: string, defaultTimeoutMs: number) {
  return new OpenRouterChatModelWithRequestTimeout(
    { model: 'test/model', apiKey: 'test-openrouter-key', baseURL, maxRetries: 0 },
    defaultTimeoutMs
  );
}

describe('OpenRouterChatModelWithRequestTimeout', () => {
  // TP01 (R8, E4)
  test('TP01 a stalled OpenRouter call is aborted after the default timeout', async () => {
    const model = buildModel(startServerThatNeverAnswers(), 50);
    const startedAt = Date.now();

    await expect(model.invoke('Build a todo app')).rejects.toThrow(/timeout|abort/i);
    expect(Date.now() - startedAt).toBeLessThan(2_000);
  });

  // TP01 (R8, E10)
  test('TP01 a caller-supplied shorter timeout wins over the default', async () => {
    const model = buildModel(startServerThatNeverAnswers(), 60_000);
    const startedAt = Date.now();

    await expect(model.invoke('Build a todo app', { timeout: 50 })).rejects.toThrow(
      /timeout|abort/i
    );
    expect(Date.now() - startedAt).toBeLessThan(2_000);
  });

  // TP01 (R8, E10)
  test('TP01 a caller-supplied longer timeout wins over a shorter default', async () => {
    const model = buildModel(startServerAnswering('Sure, here is a plan.', 300), 50);

    const message = await model.invoke('Build a todo app', { timeout: 5_000 });

    expect(message.content).toBe('Sure, here is a plan.');
  });

  // TP01 (R8, E4) — streaming calls get the same default
  test('TP01 a stalled streaming call is aborted after the default timeout', async () => {
    const model = buildModel(startServerThatNeverAnswers(), 50);

    const consumeStream = async () => {
      const stream = await model.stream('Build a todo app');
      for await (const chunk of stream) {
        void chunk;
      }
    };

    await expect(consumeStream()).rejects.toThrow(/timeout|abort/i);
  });
});

describe('createQueryModel', () => {
  // TP02 (R8)
  test('TP02 the query model is the timeout subclass with a 30 second default', () => {
    expect(QUERY_MODEL_TIMEOUT_MS).toBe(30_000);
    expect(createQueryModel()).toBeInstanceOf(OpenRouterChatModelWithRequestTimeout);
  });

  // TP02 (R8)
  test('TP02 withStructuredOutput on the timeout model still returns the parsed object', async () => {
    const model = buildModel(startServerAnswering('{"answer":"yes"}'), 5_000);
    const structured = model.withStructuredOutput(z.object({ answer: z.string() }), {
      method: 'jsonMode',
    });

    await expect(structured.invoke('Is this a web app?')).resolves.toEqual({ answer: 'yes' });
  });

  // TP02 (R8, E4) — call sites that only use withStructuredOutput still get the timeout
  test('TP02 withStructuredOutput on a stalled provider is aborted by the default timeout', async () => {
    const model = buildModel(startServerThatNeverAnswers(), 50);
    const structured = model.withStructuredOutput(z.object({ answer: z.string() }), {
      method: 'jsonMode',
    });

    await expect(structured.invoke('Is this a web app?')).rejects.toThrow(/timeout|abort/i);
  });
});

describe('plan query validation', () => {
  test.each([
    { reply: { isValid: 'valid' }, query: 'A SaaS analytics dashboard', status: 'valid' },
    { reply: { isValid: 'invalid' }, query: 'Build a dashboard', status: 'invalid' },
    { reply: { isValid: false }, query: 'Build a dashboard', status: 'invalid' },
    { reply: { status: 'invalid', isValid: true }, query: 'Build a dashboard', status: 'invalid' },
    {
      reply: { status: 'valid', isValid: 'rejected' },
      query: 'Build a dashboard',
      status: 'invalid',
    },
  ])('normalizes $reply to $status', async ({ reply, query, status }) => {
    const model = buildModel(startServerAnswering(JSON.stringify(reply)), 5_000);
    const response = await model.invoke(query);
    const invoke = spyOn(OpenRouterChatModelWithRequestTimeout.prototype, 'invoke');
    invoke.mockResolvedValue(response);
    try {
      const { validation } = await validateQueryNode({
        query,
        techStack: 'reactjs',
        mode: 'plan',
        validation: undefined,
        meaning: undefined,
      });
      expect(validation).toMatchObject({ status, isValid: status === 'valid' });
    } finally {
      invoke.mockRestore();
    }
  });
});

describe('OpenRouterChatModelWithRequestTimeout streaming', () => {
  // TP16 (R8, E4) — meaning.ts streams; a provider that stalls mid-reply must not hang the worker
  test('TP16 a stream that stalls after its first chunk is aborted by the default timeout', async () => {
    const model = buildModel(startServerThatStallsAfterOneChunk(), 100);
    const receivedText: string[] = [];
    const startedAt = Date.now();

    const consumeStream = async () => {
      const stream = await model.stream('Build a todo app');
      for await (const chunk of stream) {
        receivedText.push(
          typeof chunk.content === 'string' ? chunk.content : JSON.stringify(chunk.content)
        );
      }
    };

    await expect(consumeStream()).rejects.toThrow(/timeout|abort/i);
    expect(receivedText.join('')).toBe('Build ');
    expect(Date.now() - startedAt).toBeLessThan(2_000);
  });
});

describe('OpenRouterChatModelWithRequestTimeout finish reasons', () => {
  test('a reply cut off by the token limit is rejected, not returned', async () => {
    const model = buildModel(startServerAnswering('{"answer":"ye', 0, 'length'), 5_000);

    const call = model.invoke('Build a todo app');

    await expect(call).rejects.toBeInstanceOf(LlmFinishReasonError);
    await expect(model.invoke('Build a todo app')).rejects.toThrow(/finish reason "length"/);
  });

  test('a reply blocked by the provider content filter is rejected', async () => {
    const model = buildModel(startServerAnswering('', 0, 'content_filter'), 5_000);

    await expect(model.invoke('Build a todo app')).rejects.toThrow(/content_filter/);
  });

  test('a reply with no finish reason is rejected', async () => {
    const model = buildModel(startServerAnswering('Sure.', 0, null), 5_000);

    await expect(model.invoke('Build a todo app')).rejects.toThrow(/without a finish reason/);
  });

  test('withStructuredOutput surfaces a truncated reply as a finish reason failure, not a parse failure', async () => {
    const model = buildModel(startServerAnswering('{"answer":"ye', 0, 'length'), 5_000);
    const structured = model.withStructuredOutput(z.object({ answer: z.string() }), {
      method: 'jsonMode',
    });

    await expect(structured.invoke('Is this a web app?')).rejects.toBeInstanceOf(
      LlmFinishReasonError
    );
  });

  test('a stream that ends with stop yields every chunk and completes', async () => {
    const model = buildModel(startServerStreaming(['Build ', 'a todo app'], 'stop'), 5_000);
    const receivedText: string[] = [];

    const stream = await model.stream('Build a todo app');
    for await (const chunk of stream) {
      receivedText.push(
        typeof chunk.content === 'string' ? chunk.content : JSON.stringify(chunk.content)
      );
    }

    expect(receivedText.join('')).toBe('Build a todo app');
  });

  test('a stream cut off by the token limit fails after its chunks are delivered', async () => {
    const model = buildModel(startServerStreaming(['Build ', 'a to'], 'length'), 5_000);
    const receivedText: string[] = [];

    const consumeStream = async () => {
      const stream = await model.stream('Build a todo app');
      for await (const chunk of stream) {
        receivedText.push(
          typeof chunk.content === 'string' ? chunk.content : JSON.stringify(chunk.content)
        );
      }
    };

    await expect(consumeStream()).rejects.toBeInstanceOf(LlmFinishReasonError);
    expect(receivedText.join('')).toBe('Build a to');
  });

  test('a stream that ends without any finish reason fails', async () => {
    const model = buildModel(startServerStreaming(['Build '], null), 5_000);

    const consumeStream = async () => {
      const stream = await model.stream('Build a todo app');
      for await (const chunk of stream) {
        void chunk;
      }
    };

    await expect(consumeStream()).rejects.toThrow(/without a finish reason/);
  });
});
