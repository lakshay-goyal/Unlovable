import { describe, expect, test } from 'bun:test';

import {
  openRouterCompletionResponseSchema,
  openRouterStreamChunkSchema,
} from '@repo/validation-schemas/src/codegen/openrouter-chunk.ts';

describe('openRouterStreamChunkSchema', () => {
  test('parses a content chunk and keeps unknown provider fields', () => {
    const parsed = openRouterStreamChunkSchema.parse({
      id: 'gen-1',
      provider: 'Moonshot',
      choices: [{ index: 0, delta: { content: 'Hi', role: 'assistant' }, finish_reason: null }],
    });

    expect(parsed.choices?.[0]?.delta?.content).toBe('Hi');
    expect(parsed.choices?.[0]?.finish_reason).toBeNull();
    expect((parsed as Record<string, unknown>).provider).toBe('Moonshot');
  });

  test('parses usage numbers and an error message', () => {
    const parsed = openRouterStreamChunkSchema.parse({
      error: { message: 'Upstream overloaded', code: 502 },
      usage: { prompt_tokens: 12, completion_tokens: 3, cost: 0.0004 },
    });

    expect(parsed.error?.message).toBe('Upstream overloaded');
    expect(parsed.usage).toEqual({ prompt_tokens: 12, completion_tokens: 3, cost: 0.0004 });
  });

  test('falls back per field when the provider sends unexpected shapes', () => {
    const parsed = openRouterStreamChunkSchema.parse({
      choices: [{ delta: { content: 42 }, finish_reason: 7 }],
      usage: { prompt_tokens: 'many', completion_tokens: 3, cost: null },
    });

    expect(parsed.choices?.[0]?.delta?.content).toBeUndefined();
    expect(parsed.choices?.[0]?.finish_reason).toBeNull();
    expect(parsed.usage?.prompt_tokens).toBeUndefined();
    expect(parsed.usage?.completion_tokens).toBe(3);
    expect(parsed.usage?.cost).toBeUndefined();
  });

  test('choices that are not an array and usage that is not an object fall back', () => {
    const parsed = openRouterStreamChunkSchema.parse({ choices: 'nope', usage: 5 });

    expect(parsed.choices).toBeUndefined();
    expect(parsed.usage).toBeNull();
  });

  test('a truthy non-object error still reads as an error; a falsy one does not', () => {
    expect(openRouterStreamChunkSchema.parse({ error: 'boom' }).error).toEqual({
      message: undefined,
    });
    expect(openRouterStreamChunkSchema.parse({ error: 0 }).error).toBeNull();
  });

  test('rejects payloads that are not objects', () => {
    expect(openRouterStreamChunkSchema.safeParse(null).success).toBe(false);
    expect(openRouterStreamChunkSchema.safeParse([]).success).toBe(false);
    expect(openRouterStreamChunkSchema.safeParse('text').success).toBe(false);
    expect(openRouterStreamChunkSchema.safeParse(3).success).toBe(false);
  });
});

describe('openRouterCompletionResponseSchema', () => {
  test('parses a non-streaming completion body with extra fields', () => {
    const parsed = openRouterCompletionResponseSchema.parse({
      id: 'gen-2',
      choices: [
        { message: { role: 'assistant', content: '<boltArtifact/>' }, finish_reason: 'stop' },
      ],
      usage: { total_tokens: 10 },
    });

    expect(parsed.choices?.[0]?.message?.content).toBe('<boltArtifact/>');
    expect(parsed.choices?.[0]?.finish_reason).toBe('stop');
  });

  test('accepts null content and a body without choices', () => {
    expect(
      openRouterCompletionResponseSchema.parse({ choices: [{ message: { content: null } }] })
        .choices?.[0]?.message?.content
    ).toBeNull();
    expect(openRouterCompletionResponseSchema.parse({}).choices).toBeUndefined();
  });

  test('rejects a body whose shape is wrong', () => {
    expect(openRouterCompletionResponseSchema.safeParse({ choices: 'x' }).success).toBe(false);
    expect(
      openRouterCompletionResponseSchema.safeParse({ choices: [{ message: { content: 5 } }] })
        .success
    ).toBe(false);
    expect(openRouterCompletionResponseSchema.safeParse(null).success).toBe(false);
  });
});
