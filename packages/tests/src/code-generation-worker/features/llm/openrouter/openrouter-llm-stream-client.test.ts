import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, test } from 'bun:test';
import { LlmCallFailedError } from 'code-generation-worker/src/features/llm/llm-types.ts';
import {
  CONTINUATION_PROMPT,
  OPENROUTER_CHAT_COMPLETIONS_URL,
  OpenRouterLlmStreamClient,
} from 'code-generation-worker/src/features/llm/openrouter/openrouter-llm-stream-client.ts';

import { FakeClock } from '../../../../durable-job-runtime/testing/index';
import { ManualTimerScheduler } from '../__test-helpers__/manual-timer-scheduler';
import {
  CollectingLogger,
  FailingLlmCallLedger,
  RecordingLlmCallLedger,
} from '../__test-helpers__/recording-llm-call-ledger';
import {
  BREAK_CONNECTION,
  PAUSE_STREAM,
  ScriptedFetch,
  splitTranscriptIntoByteChunks,
  splitTranscriptIntoEvents,
} from '../__test-helpers__/scripted-fetch';

import type { LlmCallLedger } from '@repo/shared-types/code-generation-worker/features/llm/ledger/llm-call-ledger-repository';
import type {
  LlmChatRequest,
  LlmFailureReason,
} from '@repo/shared-types/code-generation-worker/features/llm/llm-types';

// LLM is never called: every HTTP answer comes from a recorded SSE transcript in __fixtures__.
function readFixture(name: string): string {
  return readFileSync(join(import.meta.dir, '__fixtures__', name), 'utf8');
}

const STOP_SHORT_REPLY = readFixture('stop-short-reply.txt');
const LENGTH_CUT_MID_ACTION = readFixture('length-cut-mid-action.txt');
const LENGTH_CONTINUATION_REST = readFixture('length-continuation-rest.txt');
const MID_STREAM_ERROR = readFixture('mid-stream-error.txt');
const KEEPALIVE_COMMENTS = readFixture('keepalive-comments.txt');
const MALFORMED_LINES = readFixture('malformed-lines.txt');
const NO_FINISH_REASON = readFixture('no-finish-reason.txt');
const CONTENT_FILTER = readFixture('content-filter.txt');

const IDLE_TIMEOUT_MS = 1_000;
const TOTAL_TIMEOUT_MS = 3_000;
const PRIMARY_MODEL = 'moonshotai/kimi-k2.5';
const FALLBACK_MODEL = 'anthropic/claude-sonnet-5-5';
const API_KEY = 'sk-or-test-key';
const SYSTEM_PROMPT_TEXT = 'You write code. SECRET-SYSTEM-PROMPT-TEXT';
const USER_PROMPT_TEXT = 'Build a todo app. SECRET-USER-PROMPT-TEXT';

const KEPT_TEXT_AFTER_FIRST_ACTION =
  '<boltArtifact id="todo-app" title="Todo app"><boltAction type="file" filePath="src/a.ts">export const a = 1;</boltAction>';
const CONTINUATION_TEXT =
  '<boltAction type="file" filePath="src/b.ts">export const b = 2;</boltAction></boltArtifact>';

function dataEvent(payload: unknown): string {
  return `data: ${JSON.stringify(payload)}\n\n`;
}

function contentEvent(content: string, finishReason: string | null = null): string {
  return dataEvent({ choices: [{ index: 0, delta: { content }, finish_reason: finishReason }] });
}

function buildRequest(overrides: Partial<LlmChatRequest> = {}): LlmChatRequest {
  return {
    purpose: 'create',
    promptVersion: 'create-v3',
    model: PRIMARY_MODEL,
    fallbackModel: null,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT_TEXT },
      { role: 'user', content: USER_PROMPT_TEXT },
    ],
    temperature: 0.2,
    maxOutputTokens: null,
    turnId: 'turn-1',
    codeGenerationId: 'codegen-1',
    continuationBoundaryTag: null,
    ...overrides,
  };
}

type TestRig = {
  client: OpenRouterLlmStreamClient;
  fetch: ScriptedFetch;
  ledger: RecordingLlmCallLedger;
  timers: ManualTimerScheduler;
  clock: FakeClock;
  logger: CollectingLogger;
};

function buildRig(
  options: {
    apiKey?: string | undefined;
    maxContinuations?: number;
    ledger?: LlmCallLedger;
    millisecondsPerBodyPart?: number;
  } = {}
): TestRig {
  const clock = new FakeClock();
  const fetch = new ScriptedFetch({
    beforeEachBodyPart: () => clock.advanceByMilliseconds(options.millisecondsPerBodyPart ?? 0),
  });
  const recordingLedger = new RecordingLlmCallLedger();
  const timers = new ManualTimerScheduler();
  const logger = new CollectingLogger();
  const client = new OpenRouterLlmStreamClient({
    apiKey: 'apiKey' in options ? options.apiKey : API_KEY,
    fetchImplementation: fetch.fetchImplementation,
    ledger: options.ledger ?? recordingLedger,
    timerScheduler: timers,
    clock,
    idleTimeoutMs: IDLE_TIMEOUT_MS,
    totalTimeoutMs: TOTAL_TIMEOUT_MS,
    maxContinuations: options.maxContinuations ?? 2,
    siteUrl: 'https://unlovable.local',
    siteName: 'Unlovable',
    log: logger.log,
  });
  return { client, fetch, ledger: recordingLedger, timers, clock, logger };
}

async function captureCallFailure(call: Promise<unknown>): Promise<unknown> {
  try {
    await call;
  } catch (error) {
    return error;
  }
  throw new Error('Expected the LLM call to fail, but it succeeded.');
}

function expectLlmFailure(error: unknown, reason: LlmFailureReason): LlmCallFailedError {
  expect(error).toBeInstanceOf(LlmCallFailedError);
  const failure = error as LlmCallFailedError;
  expect(failure.reason).toBe(reason);
  return failure;
}

/** Waits for the scripted stream to pause, or for the call to settle first (so a bug never hangs the test). */
async function waitUntilStreamPaused(fetch: ScriptedFetch, settled: Promise<unknown>) {
  await Promise.race([fetch.waitUntilPaused(), settled]);
}

describe('OpenRouterLlmStreamClient', () => {
  // TP06 (R1)
  test('TP06 calling without an API key fails with missing_api_key and sends no HTTP request', async () => {
    const rig = buildRig({ apiKey: undefined });

    const error = await captureCallFailure(rig.client.streamChatCompletion(buildRequest()));

    expectLlmFailure(error, 'missing_api_key');
    expect(rig.fetch.requests).toHaveLength(0);
    expect(rig.ledger.entries).toHaveLength(1);
    expect(rig.ledger.entries[0]?.status).toBe('failed');
  });

  // TP29 (R1)
  test('TP29 an empty API key is treated as missing', async () => {
    const rig = buildRig({ apiKey: '' });

    const error = await captureCallFailure(rig.client.streamChatCompletion(buildRequest()));

    expectLlmFailure(error, 'missing_api_key');
    expect(rig.fetch.requests).toHaveLength(0);
  });

  // TP07 (R4, R8, R14)
  test('TP07 a short stop reply returns the full text and forwards every delta in order', async () => {
    const rig = buildRig();
    rig.fetch.script({
      kind: 'stream',
      bodyParts: splitTranscriptIntoByteChunks(STOP_SHORT_REPLY, 7),
    });
    const forwardedDeltas: Array<[string, number]> = [];

    const result = await rig.client.streamChatCompletion(buildRequest(), {
      onTextDelta: async (delta, chunkIndex) => {
        forwardedDeltas.push([delta, chunkIndex]);
      },
    });

    expect(result.text).toBe('Hello, world!');
    expect(result.finishReason).toBe('stop');
    expect(result.modelUsed).toBe(PRIMARY_MODEL);
    expect(result.inputTokens).toBe(12);
    expect(result.outputTokens).toBe(3);
    expect(result.continuationCount).toBe(0);
    expect(forwardedDeltas).toEqual([
      ['Hello', 0],
      [', wor', 1],
      ['ld!', 2],
    ]);
  });

  // TP07 (R14)
  test('TP07 the request body and headers follow the OpenRouter contract, without max_tokens by default', async () => {
    const rig = buildRig();
    rig.fetch.script({ kind: 'stream', bodyParts: [STOP_SHORT_REPLY] });
    const request = buildRequest();

    await rig.client.streamChatCompletion(request);

    const sent = rig.fetch.requests[0]!;
    expect(sent.url).toBe(OPENROUTER_CHAT_COMPLETIONS_URL);
    expect(sent.method).toBe('POST');
    expect(sent.headers.authorization).toBe(`Bearer ${API_KEY}`);
    expect(sent.headers['content-type']).toBe('application/json');
    expect(sent.headers['http-referer']).toBe('https://unlovable.local');
    expect(sent.headers['x-title']).toBe('Unlovable');
    expect(sent.body).toEqual({
      model: PRIMARY_MODEL,
      messages: request.messages,
      temperature: 0.2,
      stream: true,
      usage: { include: true },
      reasoning: { enabled: false },
    });
    expect('max_tokens' in sent.body).toBe(false);
  });

  // TP07 (R14)
  test('TP07 max_tokens is sent when maxOutputTokens is set', async () => {
    const rig = buildRig();
    rig.fetch.script({ kind: 'stream', bodyParts: [STOP_SHORT_REPLY] });

    await rig.client.streamChatCompletion(buildRequest({ maxOutputTokens: 4_000 }));

    expect(rig.fetch.requests[0]?.body.max_tokens).toBe(4_000);
  });

  // TP08 (R8)
  test('TP08 a stop reply containing only whitespace fails with empty_response', async () => {
    const rig = buildRig();
    rig.fetch.script({
      kind: 'stream',
      bodyParts: [contentEvent('   \n\t '), contentEvent('', 'stop'), 'data: [DONE]\n\n'],
    });

    const error = await captureCallFailure(rig.client.streamChatCompletion(buildRequest()));

    expectLlmFailure(error, 'empty_response');
  });

  // TP09 (R2)
  test('TP09 a provider that goes silent is aborted by the idle timer with idle_timeout', async () => {
    const rig = buildRig();
    rig.fetch.script({
      kind: 'stream',
      bodyParts: [': OPENROUTER PROCESSING\n\n', PAUSE_STREAM, STOP_SHORT_REPLY],
    });
    const failure = captureCallFailure(rig.client.streamChatCompletion(buildRequest()));

    await waitUntilStreamPaused(rig.fetch, failure);
    rig.timers.fireTimersDueAt(IDLE_TIMEOUT_MS);

    expectLlmFailure(await failure, 'idle_timeout');
  });

  // TP10 (R3, E3)
  test('TP10 keep-alive comments reset the idle timer but the total timer still ends the call', async () => {
    const rig = buildRig();
    const keepAliveEvents = splitTranscriptIntoEvents(KEEPALIVE_COMMENTS);
    expect(keepAliveEvents).toHaveLength(4);
    rig.fetch.script({
      kind: 'stream',
      bodyParts: keepAliveEvents.flatMap((event) => [event, PAUSE_STREAM]),
    });
    const failure = captureCallFailure(rig.client.streamChatCompletion(buildRequest()));

    // Each keep-alive arrives before the idle timer (1 000 ms) would fire, so only the total timer may end the call.
    for (const elapsedMs of [800, 1_600, 2_400]) {
      await waitUntilStreamPaused(rig.fetch, failure);
      rig.timers.fireTimersDueAt(elapsedMs);
      rig.fetch.releasePause();
    }
    await waitUntilStreamPaused(rig.fetch, failure);
    rig.timers.fireTimersDueAt(TOTAL_TIMEOUT_MS);

    expectLlmFailure(await failure, 'total_timeout');
  });

  // TP11 (R5, E2)
  test('TP11 two malformed lines inside a good stream are skipped and the reply succeeds', async () => {
    const rig = buildRig();
    rig.fetch.script({
      kind: 'stream',
      bodyParts: splitTranscriptIntoByteChunks(MALFORMED_LINES, 5),
    });

    const result = await rig.client.streamChatCompletion(buildRequest());

    expect(result.text).toBe('Good reply');
    expect(
      rig.logger.lines.filter((line) => line.stage === 'codegen.llm.stream.malformed_line')
    ).toHaveLength(2);
  });

  // TP11 (R5)
  test('TP11 exactly 20 malformed lines are still tolerated', async () => {
    const rig = buildRig();
    rig.fetch.script({
      kind: 'stream',
      bodyParts: [
        ...Array.from({ length: 20 }, () => 'data: {broken\n\n'),
        contentEvent('Still fine'),
        contentEvent('', 'stop'),
      ],
    });

    const result = await rig.client.streamChatCompletion(buildRequest());

    expect(result.text).toBe('Still fine');
  });

  // TP11 (R5)
  test('TP11 more than 20 malformed lines fail with provider_error', async () => {
    const rig = buildRig();
    rig.fetch.script({
      kind: 'stream',
      bodyParts: [
        ...Array.from({ length: 21 }, () => 'data: {broken\n\n'),
        contentEvent('Too late'),
        contentEvent('', 'stop'),
      ],
    });

    const error = await captureCallFailure(rig.client.streamChatCompletion(buildRequest()));

    expectLlmFailure(error, 'provider_error');
  });

  // TP12 (R6)
  test('TP12 a mid-stream error object fails with provider_error carrying the provider message', async () => {
    const rig = buildRig();
    rig.fetch.script({ kind: 'stream', bodyParts: [MID_STREAM_ERROR] });

    const error = await captureCallFailure(rig.client.streamChatCompletion(buildRequest()));

    expect(expectLlmFailure(error, 'provider_error').message).toBe('Upstream overloaded');
  });

  // TP13 (R7)
  test('TP13 an HTTP 503 fails with provider_error naming the status and only the first 500 body characters', async () => {
    const rig = buildRig();
    const first500Characters = 'A'.repeat(500);
    rig.fetch.script({
      kind: 'text',
      status: 503,
      bodyText: first500Characters + 'B'.repeat(1_500),
    });

    const error = await captureCallFailure(rig.client.streamChatCompletion(buildRequest()));

    const failure = expectLlmFailure(error, 'provider_error');
    expect(failure.message).toContain('503');
    expect(failure.message).toContain(first500Characters);
    expect(failure.message).not.toContain('B');
  });

  // TP14 (R9)
  test('TP14 a length cut mid-action continues once from the last complete action and stitches the text', async () => {
    const rig = buildRig({ maxContinuations: 2 });
    rig.fetch
      .script({ kind: 'stream', bodyParts: [LENGTH_CUT_MID_ACTION] })
      .script({ kind: 'stream', bodyParts: [LENGTH_CONTINUATION_REST] });
    const request = buildRequest({ continuationBoundaryTag: '</boltAction>' });
    const chunkIndexes: number[] = [];

    const result = await rig.client.streamChatCompletion(request, {
      onTextDelta: async (_delta, chunkIndex) => {
        chunkIndexes.push(chunkIndex);
      },
    });

    expect(rig.fetch.requests).toHaveLength(2);
    expect(rig.fetch.requests[1]?.body.messages).toEqual([
      ...request.messages,
      { role: 'assistant', content: KEPT_TEXT_AFTER_FIRST_ACTION },
      { role: 'user', content: CONTINUATION_PROMPT },
    ]);
    expect(result.text).toBe(KEPT_TEXT_AFTER_FIRST_ACTION + CONTINUATION_TEXT);
    expect(result.continuationCount).toBe(1);
    expect(result.finishReason).toBe('stop');
    expect(chunkIndexes).toEqual(chunkIndexes.map((_value, position) => position));
  });

  // TP15 (R9, E7)
  test('TP15 a length cut with no complete boundary tag yet fails with truncated', async () => {
    const rig = buildRig();
    rig.fetch.script({
      kind: 'stream',
      bodyParts: [
        contentEvent(
          '<boltArtifact id="a" title="A"><boltAction type="file" filePath="a.ts">export'
        ),
        contentEvent('', 'length'),
      ],
    });

    const error = await captureCallFailure(
      rig.client.streamChatCompletion(buildRequest({ continuationBoundaryTag: '</boltAction>' }))
    );

    expectLlmFailure(error, 'truncated');
    expect(rig.fetch.requests).toHaveLength(1);
  });

  // TP15 (R9)
  test('TP15 a length cut when the request has no boundary tag fails with truncated', async () => {
    const rig = buildRig();
    rig.fetch.script({ kind: 'stream', bodyParts: [LENGTH_CUT_MID_ACTION] });

    const error = await captureCallFailure(
      rig.client.streamChatCompletion(buildRequest({ continuationBoundaryTag: null }))
    );

    expectLlmFailure(error, 'truncated');
    expect(rig.fetch.requests).toHaveLength(1);
  });

  // TP15 (R9, E8)
  test('TP15 a length cut after the last allowed continuation fails with truncated', async () => {
    const rig = buildRig({ maxContinuations: 1 });
    rig.fetch
      .script({ kind: 'stream', bodyParts: [LENGTH_CUT_MID_ACTION] })
      .script({ kind: 'stream', bodyParts: [LENGTH_CUT_MID_ACTION] });

    const error = await captureCallFailure(
      rig.client.streamChatCompletion(buildRequest({ continuationBoundaryTag: '</boltAction>' }))
    );

    expectLlmFailure(error, 'truncated');
    expect(rig.fetch.requests).toHaveLength(2);
  });

  // TP16 (R10)
  test('TP16 a content_filter finish fails with content_filtered', async () => {
    const rig = buildRig();
    rig.fetch.script({ kind: 'stream', bodyParts: [CONTENT_FILTER] });

    const error = await captureCallFailure(rig.client.streamChatCompletion(buildRequest()));

    expectLlmFailure(error, 'content_filtered');
  });

  // TP16 (R10, E10)
  test('TP16 a stream that ends with [DONE] and no finish reason fails with the exact message', async () => {
    const rig = buildRig();
    rig.fetch.script({ kind: 'stream', bodyParts: [NO_FINISH_REASON] });

    const error = await captureCallFailure(rig.client.streamChatCompletion(buildRequest()));

    expect(expectLlmFailure(error, 'provider_error').message).toBe(
      'The model stream ended without a finish reason.'
    );
  });

  // TP17 (R8, E9)
  test('TP17 a stream that closes after a stop finish reason without [DONE] succeeds', async () => {
    const rig = buildRig();
    rig.fetch.script({
      kind: 'stream',
      bodyParts: [STOP_SHORT_REPLY.replace('data: [DONE]\n\n', '')],
    });

    const result = await rig.client.streamChatCompletion(buildRequest());

    expect(result.text).toBe('Hello, world!');
  });

  // TP18 (R11, R12, E4)
  test('TP18 a 429 before any text retries once on the fallback model, which produces the result', async () => {
    const rig = buildRig();
    rig.fetch
      .script({ kind: 'text', status: 429, bodyText: 'Too Many Requests' })
      .script({ kind: 'stream', bodyParts: [STOP_SHORT_REPLY] });

    const result = await rig.client.streamChatCompletion(
      buildRequest({ fallbackModel: FALLBACK_MODEL })
    );

    expect(result.text).toBe('Hello, world!');
    expect(result.modelUsed).toBe(FALLBACK_MODEL);
    expect(rig.fetch.requests.map((request) => request.body.model)).toEqual([
      PRIMARY_MODEL,
      FALLBACK_MODEL,
    ]);
    expect(rig.ledger.entries).toHaveLength(1);
    expect(rig.ledger.entries[0]?.model).toBe(FALLBACK_MODEL);
    expect(rig.logger.stages()).toContain('codegen.llm.fallback.used');
  });

  // TP19 (R11, E5)
  test('TP19 a failure after text was streamed throws the original error without a fallback', async () => {
    const rig = buildRig();
    rig.fetch
      .script({ kind: 'stream', bodyParts: [MID_STREAM_ERROR] })
      .script({ kind: 'stream', bodyParts: [STOP_SHORT_REPLY] });

    const error = await captureCallFailure(
      rig.client.streamChatCompletion(buildRequest({ fallbackModel: FALLBACK_MODEL }))
    );

    expect(expectLlmFailure(error, 'provider_error').message).toBe('Upstream overloaded');
    expect(rig.fetch.requests).toHaveLength(1);
  });

  // TP20 (R12, E13)
  test('TP20 a successful call with one continuation writes one ledger row with summed usage', async () => {
    const millisecondsPerBodyPart = 10;
    const rig = buildRig({ millisecondsPerBodyPart });
    const firstResponseParts = splitTranscriptIntoEvents(LENGTH_CUT_MID_ACTION);
    const continuationParts = splitTranscriptIntoEvents(LENGTH_CONTINUATION_REST);
    rig.fetch
      .script({ kind: 'stream', bodyParts: firstResponseParts })
      .script({ kind: 'stream', bodyParts: continuationParts });

    const result = await rig.client.streamChatCompletion(
      buildRequest({ continuationBoundaryTag: '</boltAction>' })
    );

    const expectedLatencyMs =
      (firstResponseParts.length + continuationParts.length) * millisecondsPerBodyPart;
    expect(rig.ledger.entries).toHaveLength(1);
    const row = rig.ledger.entries[0]!;
    expect(row).toMatchObject({
      turnId: 'turn-1',
      codeGenerationId: 'codegen-1',
      purpose: 'create',
      model: PRIMARY_MODEL,
      promptVersion: 'create-v3',
      status: 'succeeded',
      finishReason: 'stop',
      inputTokens: 240,
      outputTokens: 80,
      latencyMs: expectedLatencyMs,
      timeToFirstTokenMs: millisecondsPerBodyPart,
      continuationCount: 1,
      errorMessage: null,
    });
    expect(row.costUsd).toBeCloseTo(0.015, 10);
    expect(result.latencyMs).toBe(expectedLatencyMs);
    expect(result.timeToFirstTokenMs).toBe(millisecondsPerBodyPart);
    expect(result.inputTokens).toBe(240);
    expect(result.outputTokens).toBe(80);
  });

  // TP21 (R12)
  test('TP21 a failed call writes one failed row with the reason and the model last tried', async () => {
    const rig = buildRig();
    rig.fetch
      .script({ kind: 'text', status: 503, bodyText: 'primary down' })
      .script({ kind: 'text', status: 503, bodyText: 'fallback down' });

    await captureCallFailure(
      rig.client.streamChatCompletion(buildRequest({ fallbackModel: FALLBACK_MODEL }))
    );

    expect(rig.ledger.entries).toHaveLength(1);
    const row = rig.ledger.entries[0]!;
    expect(row.status).toBe('failed');
    expect(row.model).toBe(FALLBACK_MODEL);
    expect(row.finishReason).toBeNull();
    expect(row.continuationCount).toBe(0);
    expect(row.errorMessage?.startsWith('provider_error')).toBe(true);
  });

  // TP22 (R13, E11)
  test('TP22 a ledger that throws on insert does not change the returned result', async () => {
    const failingLedger = new FailingLlmCallLedger();
    const rig = buildRig({ ledger: failingLedger });
    rig.fetch.script({ kind: 'stream', bodyParts: [STOP_SHORT_REPLY] });

    const result = await rig.client.streamChatCompletion(buildRequest());

    expect(result.text).toBe('Hello, world!');
    expect(failingLedger.insertAttempts).toBe(1);
    expect(rig.logger.stages()).toContain('codegen.llm.ledger.insert_failed');
  });

  // TP22 (R13)
  test('TP22 a ledger that throws on insert still lets the original call error through', async () => {
    const failingLedger = new FailingLlmCallLedger();
    const rig = buildRig({ ledger: failingLedger });
    rig.fetch.script({ kind: 'text', status: 500, bodyText: 'boom' });

    const error = await captureCallFailure(rig.client.streamChatCompletion(buildRequest()));

    expectLlmFailure(error, 'provider_error');
    expect(failingLedger.insertAttempts).toBe(1);
  });

  // TP23 (R4, E12)
  test('TP23 an onTextDelta handler that throws makes the call fail with that same error', async () => {
    const rig = buildRig();
    rig.fetch.script({ kind: 'stream', bodyParts: [STOP_SHORT_REPLY] });
    const handlerError = new Error('Redis publish bug');

    const error = await captureCallFailure(
      rig.client.streamChatCompletion(buildRequest(), {
        onTextDelta: async () => {
          throw handlerError;
        },
      })
    );

    expect(error).toBe(handlerError);
  });

  // TP24 (R15)
  test('TP24 logs never contain prompt text or generated text', async () => {
    const rig = buildRig();
    rig.fetch.script({ kind: 'stream', bodyParts: [STOP_SHORT_REPLY] });

    await rig.client.streamChatCompletion(buildRequest());

    const forbiddenFragments = [
      'SECRET-SYSTEM-PROMPT-TEXT',
      'SECRET-USER-PROMPT-TEXT',
      'Hello',
      ', wor',
      'ld!',
    ];
    const leakingValues = rig.logger.lines.flatMap((line) =>
      Object.values(line.fields)
        .map((value) => String(value))
        .filter((value) => forbiddenFragments.some((fragment) => value.includes(fragment)))
    );
    expect(leakingValues).toEqual([]);
    expect(rig.logger.stages()).toEqual(
      expect.arrayContaining([
        'codegen.llm.request.start',
        'codegen.llm.first_token',
        'codegen.llm.request.completed',
      ])
    );
  });

  // TP26 (R11, R12)
  test('TP26 a connection that breaks mid-body becomes provider_error and a failed ledger row', async () => {
    const rig = buildRig();
    rig.fetch.script({
      kind: 'stream',
      bodyParts: [': OPENROUTER PROCESSING\n\n', BREAK_CONNECTION],
    });

    const error = await captureCallFailure(rig.client.streamChatCompletion(buildRequest()));

    const failure = expectLlmFailure(error, 'provider_error');
    expect(failure.message.startsWith('Could not reach the model provider')).toBe(true);
    expect(rig.ledger.entries).toHaveLength(1);
    expect(rig.ledger.entries[0]?.errorMessage?.startsWith('provider_error')).toBe(true);
  });

  // TP26 (R11)
  test('TP26 a network error before any text retries once on the fallback model', async () => {
    const rig = buildRig();
    rig.fetch
      .script({ kind: 'network_error', message: 'getaddrinfo ENOTFOUND openrouter.ai' })
      .script({ kind: 'stream', bodyParts: [': OPENROUTER PROCESSING\n\n', BREAK_CONNECTION] })
      .script({ kind: 'stream', bodyParts: [STOP_SHORT_REPLY] });

    const error = await captureCallFailure(
      rig.client.streamChatCompletion(buildRequest({ fallbackModel: FALLBACK_MODEL }))
    );

    // The primary failed to connect, the fallback broke mid-body: fallback is tried exactly once.
    const failure = expectLlmFailure(error, 'provider_error');
    expect(failure.message.startsWith('Could not reach the model provider')).toBe(true);
    expect(rig.fetch.requests.map((request) => request.body.model)).toEqual([
      PRIMARY_MODEL,
      FALLBACK_MODEL,
    ]);
  });

  // TP27 (R9, R11)
  test('TP27 a continuation request that fails before its own text does not switch to the fallback model', async () => {
    const rig = buildRig();
    rig.fetch
      .script({ kind: 'stream', bodyParts: [LENGTH_CUT_MID_ACTION] })
      .script({ kind: 'text', status: 429, bodyText: 'Too Many Requests' })
      .script({ kind: 'stream', bodyParts: [STOP_SHORT_REPLY] });

    const error = await captureCallFailure(
      rig.client.streamChatCompletion(
        buildRequest({ continuationBoundaryTag: '</boltAction>', fallbackModel: FALLBACK_MODEL })
      )
    );

    expectLlmFailure(error, 'provider_error');
    expect(rig.fetch.requests).toHaveLength(2);
    expect(rig.ledger.entries).toHaveLength(1);
    expect(rig.ledger.entries[0]).toMatchObject({
      status: 'failed',
      model: PRIMARY_MODEL,
      continuationCount: 1,
    });
  });

  // TP30 (R3)
  test('TP30 the total timer also bounds a continuation request', async () => {
    const rig = buildRig();
    rig.fetch.script({ kind: 'stream', bodyParts: [LENGTH_CUT_MID_ACTION] }).script({
      kind: 'stream',
      bodyParts: splitTranscriptIntoEvents(KEEPALIVE_COMMENTS).flatMap((event) => [
        event,
        PAUSE_STREAM,
      ]),
    });
    const failure = captureCallFailure(
      rig.client.streamChatCompletion(buildRequest({ continuationBoundaryTag: '</boltAction>' }))
    );

    // The continuation keeps sending keep-alives before each idle deadline; only the call-wide total timer may fire.
    for (const elapsedMs of [900, 1_800, 2_700]) {
      await waitUntilStreamPaused(rig.fetch, failure);
      rig.timers.fireTimersDueAt(elapsedMs);
      rig.fetch.releasePause();
    }
    await waitUntilStreamPaused(rig.fetch, failure);
    rig.timers.fireTimersDueAt(TOTAL_TIMEOUT_MS);

    expectLlmFailure(await failure, 'total_timeout');
    expect(rig.fetch.requests).toHaveLength(2);
    expect(rig.ledger.entries[0]?.continuationCount).toBe(1);
  });

  // TP30 (R2, R3)
  test('TP30 no timer is left pending after success, after a failure, or after a missing key', async () => {
    const successRig = buildRig();
    successRig.fetch.script({ kind: 'stream', bodyParts: [STOP_SHORT_REPLY] });
    await successRig.client.streamChatCompletion(buildRequest());

    const failureRig = buildRig();
    failureRig.fetch.script({ kind: 'text', status: 500, bodyText: 'boom' });
    await captureCallFailure(failureRig.client.streamChatCompletion(buildRequest()));

    const missingKeyRig = buildRig({ apiKey: undefined });
    await captureCallFailure(missingKeyRig.client.streamChatCompletion(buildRequest()));

    expect(successRig.timers.pendingTimerCount()).toBe(0);
    expect(failureRig.timers.pendingTimerCount()).toBe(0);
    expect(missingKeyRig.timers.pendingTimerCount()).toBe(0);
  });
});
