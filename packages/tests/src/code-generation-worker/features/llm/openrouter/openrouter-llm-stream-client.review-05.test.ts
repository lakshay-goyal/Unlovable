import { describe, expect, test } from 'bun:test';
import { LlmCallFailedError } from 'code-generation-worker/src/features/llm/llm-types.ts';
import { OpenRouterLlmStreamClient } from 'code-generation-worker/src/features/llm/openrouter/openrouter-llm-stream-client.ts';

import { FakeClock } from '../../../../durable-job-runtime/testing/index';
import { ManualTimerScheduler } from '../__test-helpers__/manual-timer-scheduler';
import {
  CollectingLogger,
  RecordingLlmCallLedger,
} from '../__test-helpers__/recording-llm-call-ledger';
import { ScriptedFetch } from '../__test-helpers__/scripted-fetch';

import type {
  LlmCallLedger,
  LlmCallLedgerEntry,
} from '@repo/shared-types/code-generation-worker/features/llm/ledger/llm-call-ledger-repository';
import type { LlmChatRequest } from '@repo/shared-types/code-generation-worker/features/llm/llm-types';

// Review 05 F1 (bounded ledger write) and F3 (raw finish reason in the error message).
// LLM is never called: every HTTP answer is a scripted SSE body.

const LEDGER_TIMEOUT_MS = 500;
const STILL_WAITING = 'still_waiting';

function contentEvent(content: string, finishReason: string | null = null): string {
  const payload = { choices: [{ index: 0, delta: { content }, finish_reason: finishReason }] };
  return `data: ${JSON.stringify(payload)}\n\n`;
}

function buildRequest(): LlmChatRequest {
  return {
    purpose: 'create',
    promptVersion: 'create-v3',
    model: 'moonshotai/kimi-k2.5',
    fallbackModel: null,
    messages: [{ role: 'user', content: 'Build a todo app.' }],
    temperature: 0.2,
    maxOutputTokens: null,
    turnId: 'turn-1',
    codeGenerationId: 'codegen-1',
    continuationBoundaryTag: null,
  };
}

/** Ledger whose insert never settles, as if Postgres stopped answering mid-connect. */
class HangingLlmCallLedger implements LlmCallLedger {
  private notifyStarted: () => void = () => undefined;
  readonly started = new Promise<void>((resolve) => {
    this.notifyStarted = resolve;
  });

  recordLlmCall(): Promise<void> {
    this.notifyStarted();
    return new Promise<void>(() => undefined);
  }
}

function buildRig(ledger: LlmCallLedger) {
  const fetch = new ScriptedFetch();
  const timers = new ManualTimerScheduler();
  const logger = new CollectingLogger();
  const client = new OpenRouterLlmStreamClient({
    apiKey: 'sk-or-test-key',
    fetchImplementation: fetch.fetchImplementation,
    ledger,
    timerScheduler: timers,
    clock: new FakeClock(),
    idleTimeoutMs: 1_000,
    totalTimeoutMs: 3_000,
    maxContinuations: 2,
    siteUrl: 'https://unlovable.local',
    siteName: 'Unlovable',
    ledgerTimeoutMs: LEDGER_TIMEOUT_MS,
    log: logger.log,
  });
  return { client, fetch, timers, logger };
}

/** Settles with the call outcome, or STILL_WAITING if the call is still stuck after a short wait. */
async function settleOrReportStuck(call: Promise<unknown>) {
  const outcome = call.then(
    (value) => ({ kind: 'returned' as const, value }),
    (error: unknown) => ({ kind: 'threw' as const, error })
  );
  return Promise.race([outcome, Bun.sleep(200).then(() => STILL_WAITING)]);
}

describe('review 05 F1: the ledger write is bounded by a timeout', () => {
  test('a ledger insert that never settles does not hold back a successful result', async () => {
    const ledger = new HangingLlmCallLedger();
    const { client, fetch, timers, logger } = buildRig(ledger);
    fetch.script({
      kind: 'stream',
      bodyParts: [contentEvent('Hello', null), contentEvent(' world', 'stop'), 'data: [DONE]\n\n'],
    });

    const call = client.streamChatCompletion(buildRequest());
    await ledger.started;
    timers.fireTimersDueAt(LEDGER_TIMEOUT_MS);
    const outcome = await settleOrReportStuck(call);

    expect(outcome).not.toBe(STILL_WAITING);
    expect(outcome).toMatchObject({ kind: 'returned', value: { text: 'Hello world' } });
    const ledgerFailure = logger.lines.find(
      (line) => line.stage === 'codegen.llm.ledger.insert_failed'
    );
    expect(ledgerFailure?.fields.error).toBe('timeout');
    expect(timers.pendingTimerCount()).toBe(0);
  });

  test('a ledger insert that never settles does not hold back the original failure', async () => {
    const ledger = new HangingLlmCallLedger();
    const { client, fetch, timers, logger } = buildRig(ledger);
    fetch.script({ kind: 'text', status: 503, bodyText: 'upstream unavailable' });

    const call = client.streamChatCompletion(buildRequest());
    await ledger.started;
    timers.fireTimersDueAt(LEDGER_TIMEOUT_MS);
    const outcome = await settleOrReportStuck(call);

    expect(outcome).not.toBe(STILL_WAITING);
    expect(outcome).toMatchObject({ kind: 'threw' });
    const error = (outcome as { error: unknown }).error;
    expect(error).toBeInstanceOf(LlmCallFailedError);
    expect((error as LlmCallFailedError).reason).toBe('provider_error');
    expect((error as LlmCallFailedError).message).toContain('HTTP 503');
    expect(logger.stages()).toContain('codegen.llm.ledger.insert_failed');
    expect(timers.pendingTimerCount()).toBe(0);
  });

  test('a fast ledger insert leaves no ledger timer behind and logs no failure', async () => {
    const ledger = new RecordingLlmCallLedger();
    const { client, fetch, timers, logger } = buildRig(ledger);
    fetch.script({ kind: 'stream', bodyParts: [contentEvent('Hi', 'stop'), 'data: [DONE]\n\n'] });

    const result = await client.streamChatCompletion(buildRequest());

    expect(result.text).toBe('Hi');
    expect(ledger.entries).toHaveLength(1);
    expect(logger.stages()).not.toContain('codegen.llm.ledger.insert_failed');
    expect(timers.pendingTimerCount()).toBe(0);
  });
});

describe('review 05 F3: an unusable finish reason keeps the provider label', () => {
  test('finish_reason "tool_calls" is named in the error and the ledger row', async () => {
    const ledger = new RecordingLlmCallLedger();
    const { client, fetch } = buildRig(ledger);
    fetch.script({
      kind: 'stream',
      bodyParts: [contentEvent('partial', 'tool_calls'), 'data: [DONE]\n\n'],
    });

    let failure: unknown;
    try {
      await client.streamChatCompletion(buildRequest());
    } catch (error) {
      failure = error;
    }

    expect(failure).toBeInstanceOf(LlmCallFailedError);
    expect((failure as LlmCallFailedError).reason).toBe('provider_error');
    expect((failure as LlmCallFailedError).message).toBe(
      'The model stopped with finish reason "tool_calls".'
    );
    const row = ledger.entries[0] as LlmCallLedgerEntry;
    expect(row.errorMessage).toContain('"tool_calls"');
  });
});
