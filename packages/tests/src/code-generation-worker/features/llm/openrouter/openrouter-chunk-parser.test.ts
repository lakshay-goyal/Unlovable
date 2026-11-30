import { describe, expect, test } from 'bun:test';
import {
  mapOpenRouterFinishReason,
  parseOpenRouterStreamLine,
} from 'code-generation-worker/src/features/llm/openrouter/openrouter-chunk-parser.ts';

describe('parseOpenRouterStreamLine', () => {
  // TP03 (R5)
  test('TP03 blank lines, comments and non-data lines are ignored', () => {
    expect(parseOpenRouterStreamLine('')).toEqual({ kind: 'ignore' });
    expect(parseOpenRouterStreamLine('   ')).toEqual({ kind: 'ignore' });
    expect(parseOpenRouterStreamLine(': OPENROUTER PROCESSING')).toEqual({ kind: 'ignore' });
    expect(parseOpenRouterStreamLine('event: message')).toEqual({ kind: 'ignore' });
  });

  // TP03 (R5)
  test('TP03 the [DONE] line ends the stream', () => {
    expect(parseOpenRouterStreamLine('data: [DONE]')).toEqual({ kind: 'done' });
  });

  // TP03 (R5)
  test('TP03 a data line that is not valid JSON is malformed instead of throwing', () => {
    expect(parseOpenRouterStreamLine('data: {"choices":[{"delta":{"content":"oops"')).toEqual({
      kind: 'malformed',
    });
    expect(parseOpenRouterStreamLine('data: not json at all')).toEqual({ kind: 'malformed' });
  });

  // TP03 (R6)
  test('TP03 an error object becomes provider_error with the provider message or a readable default', () => {
    expect(
      parseOpenRouterStreamLine('data: {"error":{"message":"Upstream overloaded","code":502}}')
    ).toEqual({ kind: 'provider_error', message: 'Upstream overloaded' });
    expect(parseOpenRouterStreamLine('data: {"error":{"code":500}}')).toEqual({
      kind: 'provider_error',
      message: 'The model provider returned an error.',
    });
  });

  // TP03 (R4)
  test('TP03 a normal chunk yields its text delta, no finish reason and no usage', () => {
    const line =
      'data: {"id":"gen-1","choices":[{"index":0,"delta":{"content":"Hello"},"finish_reason":null}]}';

    expect(parseOpenRouterStreamLine(line)).toEqual({
      kind: 'chunk',
      textDelta: 'Hello',
      finishReason: null,
      usage: null,
    });
  });

  // TP03 (R12)
  test('TP03 a final chunk yields finish reason and usage converted to tokens and cost', () => {
    const line =
      'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":12,"completion_tokens":3,"total_tokens":15,"cost":0.0004}}';

    expect(parseOpenRouterStreamLine(line)).toEqual({
      kind: 'chunk',
      textDelta: '',
      finishReason: 'stop',
      usage: { inputTokens: 12, outputTokens: 3, costUsd: 0.0004 },
    });
  });

  // TP03 (R12)
  test('TP03 usage without a cost field reports costUsd null', () => {
    const line =
      'data: {"choices":[{"delta":{"content":""},"finish_reason":null}],"usage":{"prompt_tokens":20,"completion_tokens":2}}';

    expect(parseOpenRouterStreamLine(line)).toEqual({
      kind: 'chunk',
      textDelta: '',
      finishReason: null,
      usage: { inputTokens: 20, outputTokens: 2, costUsd: null },
    });
  });

  // TP28 (R12)
  test('TP28 a usage-only final chunk with an empty choices list parses without throwing', () => {
    const line =
      'data: {"id":"gen-1","choices":[],"usage":{"prompt_tokens":12,"completion_tokens":3,"total_tokens":15,"cost":0.0004}}';

    expect(parseOpenRouterStreamLine(line)).toEqual({
      kind: 'chunk',
      textDelta: '',
      finishReason: null,
      usage: { inputTokens: 12, outputTokens: 3, costUsd: 0.0004 },
    });
  });

  test('JSON that is not a chunk object is malformed', () => {
    expect(parseOpenRouterStreamLine('data: [1,2,3]')).toEqual({ kind: 'malformed' });
    expect(parseOpenRouterStreamLine('data: null')).toEqual({ kind: 'malformed' });
    expect(parseOpenRouterStreamLine('data: "text"')).toEqual({ kind: 'malformed' });
  });

  test('fields with unexpected types fall back instead of failing the chunk', () => {
    const line =
      'data: {"choices":[{"delta":{"content":42},"finish_reason":7}],"usage":{"prompt_tokens":"many","completion_tokens":3,"cost":null}}';

    expect(parseOpenRouterStreamLine(line)).toEqual({
      kind: 'chunk',
      textDelta: '',
      finishReason: null,
      usage: { inputTokens: null, outputTokens: 3, costUsd: null },
    });
  });

  test('a non-object error and an empty error message use the default provider message', () => {
    expect(parseOpenRouterStreamLine('data: {"error":"boom"}')).toEqual({
      kind: 'provider_error',
      message: 'The model provider returned an error.',
    });
    expect(parseOpenRouterStreamLine('data: {"error":{"message":""}}')).toEqual({
      kind: 'provider_error',
      message: 'The model provider returned an error.',
    });
  });
});

describe('mapOpenRouterFinishReason', () => {
  // TP04 (R10)
  test('TP04 provider finish reasons map onto the five known reasons or null', () => {
    expect(mapOpenRouterFinishReason('stop')).toBe('stop');
    expect(mapOpenRouterFinishReason('length')).toBe('length');
    expect(mapOpenRouterFinishReason('content_filter')).toBe('content_filter');
    expect(mapOpenRouterFinishReason('error')).toBe('error');
    expect(mapOpenRouterFinishReason('tool_calls')).toBe('unknown');
    expect(mapOpenRouterFinishReason(null)).toBeNull();
  });
});
