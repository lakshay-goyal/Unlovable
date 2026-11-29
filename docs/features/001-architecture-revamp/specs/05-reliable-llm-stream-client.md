# Spec 05 — Reliable LLM stream client

Feature: 001-architecture-revamp · Task: T05 · Tier: deep · P: P6,P7,P8 ·
Depends: T00

## Problem

Every code-writing call today goes through
`apps/code-generation-worker/src/features/code-generation/openrouter.ts:33-150`.
The `fetch` at `:44` has no `AbortController`, so a stalled provider blocks the
worker forever. `finish_reason` is never read (`:103-106`), so a reply cut off
by the length limit silently loses its last file. A mid-stream `{"error": …}`
payload is skipped as "no delta", and one malformed line makes `JSON.parse` at
`:103` throw and fail the whole job. The repair call at
`sandbox-preview-runner.ts:546-594` repeats the same problems without streaming.
The model is hard-coded (`config.ts:13`), there is no fallback model, and
nothing records tokens, cost, latency or prompt version.

When this task is done, `apps/code-generation-worker/src/features/llm/` contains
one small, well-tested client that implements the `LlmStreamClient` interface
from spec 00 § H: it times out on silence and on total duration, treats every
finish reason other than a normal stop as a typed failure, continues a
length-truncated reply from the last complete boundary tag, survives malformed
lines, retries once on a fallback model when the first model fails before
writing anything, and writes one `llm_call` ledger row per call. Specs 06 and 07
use it through the interface.

## Requirements

- **R1** (P7) When `streamChatCompletion` is called without an OpenRouter API
  key, the LLM client shall throw `LlmCallFailedError` with reason
  `missing_api_key` and make no HTTP request.
- **R2** (P6) When the provider sends no bytes for `idleTimeoutMs`, the LLM
  client shall abort the request and throw `LlmCallFailedError` with reason
  `idle_timeout`.
- **R3** (P6) When a call (including its continuations) lasts longer than
  `totalTimeoutMs`, the LLM client shall abort the request and throw
  `LlmCallFailedError` with reason `total_timeout`, even if the provider keeps
  sending keep-alive comments.
- **R4** (P7) While a stream is being read, the LLM client shall join byte
  chunks into complete lines (including UTF-8 characters split across chunks),
  pass each text delta to `onTextDelta(delta, chunkIndex)` in order, and return
  the full text.
- **R5** (P7) If a `data:` line is not valid JSON, then the LLM client shall log
  `codegen.llm.stream.malformed_line` and skip it; if more than 20 such lines
  arrive in one stream, it shall throw `LlmCallFailedError` with reason
  `provider_error`.
- **R6** (P7) If the stream contains an `error` object, then the LLM client
  shall throw `LlmCallFailedError` with reason `provider_error` and the
  provider's message.
- **R7** (P7) If the HTTP response status is not 2xx, then the LLM client shall
  throw `LlmCallFailedError` with reason `provider_error` whose message contains
  the status code and at most the first 500 characters of the body.
- **R8** (P7) When the finish reason is `stop`, the LLM client shall return the
  text; if that text is empty or only whitespace, it shall throw
  `LlmCallFailedError` with reason `empty_response`.
- **R9** (P7) When the finish reason is `length` and the request has a
  `continuationBoundaryTag` and fewer than `maxContinuations` continuations were
  made, the LLM client shall keep the text up to the end of the last copy of
  that tag, ask the model to continue with `CONTINUATION_PROMPT`, and append the
  continuation; otherwise it shall throw `LlmCallFailedError` with reason
  `truncated`.
- **R10** (P7) When the finish reason is `content_filter`, the LLM client shall
  throw `LlmCallFailedError` with reason `content_filtered`; when the stream
  ends without any finish reason, it shall throw `provider_error` with the
  message `The model stream ended without a finish reason.`
- **R11** (P8) If the first model fails with `provider_error` or `idle_timeout`
  before any text arrived and the request names a different `fallbackModel`,
  then the LLM client shall log `codegen.llm.fallback.used` and retry the call
  exactly once on the fallback model.
- **R12** (P8) The LLM client shall write exactly one `llm_call` row per
  `streamChatCompletion` call, for success and failure, with purpose, model
  actually used, prompt version, status, finish reason, summed tokens and cost,
  latency, time to first token and continuation count.
- **R13** (P6) If writing the `llm_call` row fails, then the LLM client shall
  log `codegen.llm.ledger.insert_failed` and still return the result (or throw
  the original call error).
- **R14** (P7) The LLM client shall send `stream: true`,
  `usage: { include: true }`, `reasoning: { enabled: false }`, the request's
  model, messages and temperature, `max_tokens` only when `maxOutputTokens` is
  set, and the OpenRouter attribution headers.
- **R15** (P6) The LLM client shall never log prompt text, message content or
  generated text; logs carry purpose, model, ids, counts and reasons only.

## Decisions

- Timers are injected through a tiny `TimerScheduler` (`setTimer`, `clearTimer`)
  so tests fire them by hand — coding-style § 6 "time comes from a clock", test
  rules "no wall-clock sleeps".
- Keep-alive comment lines (`: OPENROUTER PROCESSING`) reset the idle timer
  because bytes arrived; the total timer still bounds the call — a slow but
  alive provider is not cut off, a stuck one is.
- `reasoning: { enabled: false }` stays on every request —
  `openrouter.ts:52-59`, commit `d1faae3` (kimi-k2.5 otherwise spends the whole
  budget reasoning and returns no content).
- Continuation cuts at the end of the last boundary tag (`</boltAction>` for
  create, `</edit>` for edits) so the continued text never starts in the middle
  of a file — architecture doc § LLM stream ("continue generation from the last
  complete action").
- The fallback retry happens only when nothing was streamed yet: callers already
  forwarded deltas to the browser, and mixing two models' text would corrupt the
  artifact.
- One ledger row per `streamChatCompletion` call (not per HTTP request):
  continuations and fallback attempts are summed, `model` is the model that
  produced the returned text (or the last one tried on failure).
- `costUsd` comes from OpenRouter's `usage.cost` when present, otherwise `null`;
  no local price table (simplicity).
- `createOpenRouterLlmStreamClient()` reads `serviceConfiguration` (spec 00 §
  H); `OPENROUTER_SITE_URL` / `OPENROUTER_SITE_NAME` are read once in this
  feature's wiring with the same defaults as `openrouter.ts:28-29` (they are
  existing variables, not new ones).

## Contracts

Shared shapes (`LlmChatRequest`, `LlmChatResult`, `LlmStreamHandlers`,
`LlmFailureReason`, `LlmCallFailedError`, `LlmStreamClient`) are in spec 00 § H
(`features/llm/llm-types.ts`). This spec adds:

```ts
// features/llm/timer-scheduler.ts
export type TimerHandle = { readonly id: number };
export interface TimerScheduler {
  setTimer(callback: () => void, delayMs: number): TimerHandle;
  clearTimer(handle: TimerHandle): void;
}
export const realTimerScheduler: TimerScheduler; // wraps global setTimeout / clearTimeout

// features/llm/sse-line-reader.ts
export class ServerSentEventLineReader {
  /** Feed raw bytes; returns every complete line (without the trailing \n or \r\n). */
  pushBytes(bytes: Uint8Array): string[];
  /** Call once at the end; returns the last partial line if any. */
  finish(): string[];
}

// features/llm/openrouter-chunk-parser.ts
export type OpenRouterUsage = {
  inputTokens: number | null;
  outputTokens: number | null;
  costUsd: number | null;
};
export type ParsedOpenRouterLine =
  | { kind: 'ignore' } // blank line, "event:" line, ": comment"
  | { kind: 'done' } // data: [DONE]
  | { kind: 'malformed' } // data: <not JSON>
  | { kind: 'provider_error'; message: string }
  | {
      kind: 'chunk';
      textDelta: string;
      finishReason: string | null;
      usage: OpenRouterUsage | null;
    };
export function parseOpenRouterStreamLine(line: string): ParsedOpenRouterLine;
export function mapOpenRouterFinishReason(
  rawFinishReason: string | null
): LlmFinishReason | null;
// 'stop' → 'stop', 'length' → 'length', 'content_filter' → 'content_filter', 'error' → 'error',
// any other non-null string → 'unknown', null → null

// features/llm/llm-model-fallback.ts
export function shouldRetryWithFallbackModel(input: {
  error: LlmCallFailedError;
  hasReceivedFirstTextDelta: boolean;
  currentModel: string;
  fallbackModel: string | null;
}): boolean;
// true only when !hasReceivedFirstTextDelta && fallbackModel !== null && fallbackModel !== currentModel
// && (error.reason === 'provider_error' || error.reason === 'idle_timeout')

// features/llm/llm-call-ledger-repository.ts
export type LlmCallLedgerEntry = {
  turnId: string | null;
  codeGenerationId: string | null;
  purpose: LlmCallPurpose;
  model: string;
  promptVersion: string;
  status: 'succeeded' | 'failed';
  finishReason: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  costUsd: number | null;
  latencyMs: number;
  timeToFirstTokenMs: number | null;
  continuationCount: number;
  errorMessage: string | null;
};
export interface LlmCallLedger {
  recordLlmCall(entry: LlmCallLedgerEntry): Promise<void>;
}
export class PostgresLlmCallLedger implements LlmCallLedger {
  constructor(database = db);
}
// INSERT INTO llm_call (id = randomUUID(), …entry fields…, created_at default now())
// drizzle: database.insert(llmCall).values({ id: randomUUID(), ...entry })

// features/llm/openrouter-llm-stream-client.ts
export const OPENROUTER_CHAT_COMPLETIONS_URL =
  'https://openrouter.ai/api/v1/chat/completions';
export const MAXIMUM_MALFORMED_LINES_PER_STREAM = 20;
export const PROVIDER_ERROR_BODY_PREVIEW_CHARACTERS = 500;
export const CONTINUATION_PROMPT =
  'Continue exactly where you stopped. Do not repeat anything you already wrote. Start with the next action.';
export type OpenRouterLlmStreamClientDependencies = {
  apiKey: string | undefined;
  fetchImplementation: typeof fetch;
  ledger: LlmCallLedger;
  timerScheduler: TimerScheduler;
  clock: Clock;
  idleTimeoutMs: number;
  totalTimeoutMs: number;
  maxContinuations: number;
  siteUrl: string;
  siteName: string;
};
export class OpenRouterLlmStreamClient implements LlmStreamClient {
  constructor(dependencies: OpenRouterLlmStreamClientDependencies);
  streamChatCompletion(
    request: LlmChatRequest,
    handlers?: LlmStreamHandlers
  ): Promise<LlmChatResult>;
}
export function createOpenRouterLlmStreamClient(): LlmStreamClient; // production wiring, replaces the spec 00 stub
```

HTTP request (one per attempt or continuation):

```
POST https://openrouter.ai/api/v1/chat/completions
Authorization: Bearer <apiKey>
Content-Type: application/json
HTTP-Referer: <siteUrl>      (default https://unlovable.local)
X-Title: <siteName>          (default Unlovable)

{ "model": "<model>", "messages": [...], "temperature": <n>, "stream": true,
  "usage": { "include": true }, "reasoning": { "enabled": false },
  "max_tokens": <maxOutputTokens>   // only when not null }
```

Log stages (all `logGenerationPipelineEvent`, fields never contain message
text):

| Stage                               | Level | Fields                                                                                                        |
| ----------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------- |
| `codegen.llm.request.start`         | info  | purpose, model, promptVersion, turnId, codeGenerationId, attempt (`primary` / `fallback`), continuationNumber |
| `codegen.llm.first_token`           | info  | purpose, model, timeToFirstTokenMs                                                                            |
| `codegen.llm.stream.malformed_line` | warn  | purpose, model, malformedLineCount                                                                            |
| `codegen.llm.continuation.start`    | info  | purpose, model, continuationNumber, keptCharacters                                                            |
| `codegen.llm.fallback.used`         | warn  | purpose, primaryModel, fallbackModel, reason                                                                  |
| `codegen.llm.request.failed`        | error | purpose, model, reason, latencyMs                                                                             |
| `codegen.llm.request.completed`     | info  | purpose, model, finishReason, latencyMs, inputTokens, outputTokens, continuationCount                         |
| `codegen.llm.ledger.insert_failed`  | error | purpose, model, error (error message only)                                                                    |

## Changes

1. `apps/code-generation-worker/src/features/llm/timer-scheduler.ts` (new) —
   `TimerScheduler`, `realTimerScheduler`.
2. `apps/code-generation-worker/src/features/llm/__test-helpers__/manual-timer-scheduler.ts`
   (new) — `ManualTimerScheduler implements TimerScheduler` with
   `fireTimersDueAt(elapsedMs)` / `fireAllPendingTimers()` /
   `pendingTimerCount()`; used only by tests.
3. `apps/code-generation-worker/src/features/llm/sse-line-reader.ts` (new) —
   `ServerSentEventLineReader`. Uses one `TextDecoder` with `{ stream: true }`,
   a `bufferedText` string, splits on `\n`, strips a trailing `\r`, keeps the
   last partial piece in the buffer (same idea as `openrouter.ts:85-88`, moved
   into its own class).
4. `apps/code-generation-worker/src/features/llm/openrouter-chunk-parser.ts`
   (new) — `parseOpenRouterStreamLine`, `mapOpenRouterFinishReason`. Steps: trim
   line; empty or starting with `:` or not starting with `data:` → `ignore`;
   payload `[DONE]` → `done`; `JSON.parse` inside `try`/`catch` → `malformed`;
   object with `error` → `provider_error` with `error.message` (or
   `'The model provider returned an error.'`); else read
   `choices[0].delta.content` (string or `''`), `choices[0].finish_reason`
   (string or `null`), and `usage` (`prompt_tokens`, `completion_tokens`, `cost`
   → numbers or `null`).
5. `apps/code-generation-worker/src/features/llm/llm-model-fallback.ts` (new) —
   `shouldRetryWithFallbackModel` per Contracts.
6. `apps/code-generation-worker/src/features/llm/llm-call-ledger-repository.ts`
   (new) — `LlmCallLedger`, `PostgresLlmCallLedger`, modelled on the repository
   style of
   `apps/code-generation-worker/src/features/code-generation/repository.ts:26-36`.
7. `apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.ts`
   — replace the spec 00 stub with `OpenRouterLlmStreamClient` and
   `createOpenRouterLlmStreamClient`. Algorithm below.
8. `apps/code-generation-worker/src/features/llm/__fixtures__/` (new) — recorded
   SSE transcripts as `.txt` files: `stop-short-reply.txt`,
   `length-cut-mid-action.txt`, `length-continuation-rest.txt`,
   `mid-stream-error.txt`, `keepalive-comments.txt`, `malformed-lines.txt`,
   `no-finish-reason.txt`, `content-filter.txt`.
9. Tests (new): `sse-line-reader.test.ts`, `openrouter-chunk-parser.test.ts`,
   `llm-model-fallback.test.ts`, `openrouter-llm-stream-client.test.ts`,
   `llm-call-ledger-repository.integration.test.ts` (skips without Postgres),
   plus `__test-helpers__/scripted-fetch.ts` (builds a `Response` whose body is
   a `ReadableStream` emitting given byte chunks, optionally pausing until the
   test releases the next chunk) and
   `__test-helpers__/recording-llm-call-ledger.ts`.
10. `docs/learn/05-reliable-llm-stream-client.md` (new) — learning note.

### `streamChatCompletion` algorithm (in `openrouter-llm-stream-client.ts`)

Public method, split into small private methods:

```
streamChatCompletion(request, handlers):
  Step 1  if apiKey missing → record ledger (status failed, reason missing_api_key, latency 0)
          and throw LlmCallFailedError('missing_api_key', 'OPENROUTER_API_KEY is required to call the model.')
  Step 2  callStartedAt = clock.now(); create one CallProgress object:
          { textSoFar: '', chunkIndex: 0, continuationCount: 0, inputTokens: null, outputTokens: null,
            costUsd: null, firstTextDeltaAt: null, modelUsed: request.model }
  Step 3  start the TOTAL timer once for the whole call (all attempts + continuations):
          totalTimer = timerScheduler.setTimer(() => totalDeadlineReached = true; activeAbortController?.abort('total_timeout'), totalTimeoutMs)
  Step 4  try runAttemptWithContinuations(model = request.model)
          catch error:
            if error is LlmCallFailedError and shouldRetryWithFallbackModel(...):
              log codegen.llm.fallback.used; progress.modelUsed = request.fallbackModel
              runAttemptWithContinuations(model = request.fallbackModel)   // errors from here are final
            else rethrow
  Step 5  finally clearTimer(totalTimer)
  Step 6  on success: ledger row status 'succeeded'; log request.completed; return LlmChatResult
          on failure: ledger row status 'failed' with error.reason as errorMessage prefix; log request.failed; throw
```

```
runAttemptWithContinuations(model):
  messages = request.messages
  loop:
    outcome = streamOneHttpRequest(model, messages)     // returns { finishReason }
    if outcome.finishReason === 'stop':
       if progress.textSoFar.trim() === '' → throw LlmCallFailedError('empty_response', 'The model returned an empty reply.')
       return
    if outcome.finishReason === 'length':
       if request.continuationBoundaryTag is null or progress.continuationCount >= maxContinuations
          → throw LlmCallFailedError('truncated', 'The model reply was cut off by the length limit.')
       keptText = cutTextAfterLastBoundaryTag(progress.textSoFar, request.continuationBoundaryTag)
       if keptText === '' → throw truncated (nothing complete to continue from)
       progress.textSoFar = keptText; progress.continuationCount += 1
       messages = [...request.messages, { role: 'assistant', content: keptText }, { role: 'user', content: CONTINUATION_PROMPT }]
       log codegen.llm.continuation.start; continue loop
    if outcome.finishReason === 'content_filter' → throw LlmCallFailedError('content_filtered', 'The model provider blocked this reply.')
    if outcome.finishReason === null → throw LlmCallFailedError('provider_error', 'The model stream ended without a finish reason.')
    otherwise ('error' / 'unknown') → throw LlmCallFailedError('provider_error', `The model stopped with finish reason "<raw>".`)
```

Note on continuation and deltas: deltas already forwarded through `onTextDelta`
are not "taken back"; the cut only affects the returned text. Callers (specs
06, 07) parse the returned text, not the forwarded deltas, so the result is
always consistent. `chunkIndex` keeps increasing across continuations.

```
streamOneHttpRequest(model, messages):
  Step 1  abortController = new AbortController(); activeAbortController = abortController
          if totalDeadlineReached → throw total_timeout
  Step 2  idleTimer = setTimer(() => abortController.abort('idle_timeout'), idleTimeoutMs)
  Step 3  response = await fetchImplementation(URL, { method: 'POST', headers, body, signal })
          network error / abort → convertAbortOrNetworkError (below)
  Step 4  if !response.ok → body = await response.text() (catch → ''), throw
          LlmCallFailedError('provider_error', `The model provider answered HTTP ${status}: ${body.slice(0, 500)}`)
          if response.body is null → throw provider_error 'The model provider sent no response body.'
  Step 5  lineReader = new ServerSentEventLineReader(); finishReason = null; malformedCount = 0
          for await (bytes of response.body):
             resetIdleTimer()                      // any byte, including ": OPENROUTER PROCESSING"
             for line of lineReader.pushBytes(bytes): handleLine(line)
          for line of lineReader.finish(): handleLine(line)
  handleLine(line):
     parsed = parseOpenRouterStreamLine(line)
     ignore → nothing; done → stop reading; malformed → malformedCount += 1, log warn,
        if malformedCount > 20 → throw provider_error 'The model stream sent too many unreadable lines.'
     provider_error → throw LlmCallFailedError('provider_error', parsed.message)
     chunk → if textDelta !== '': progress.textSoFar += delta; if first → firstTextDeltaAt = now, log first_token;
               await handlers.onTextDelta?.(delta, progress.chunkIndex); progress.chunkIndex += 1
             if finishReason → finishReason = mapOpenRouterFinishReason(...)
             if usage → add tokens / cost to progress (null + n = n)
  Step 6  finally clearTimer(idleTimer); activeAbortController = null
  Step 7  return { finishReason }

convertAbortOrNetworkError(error, abortController):
  abortController.signal.reason === 'total_timeout' → LlmCallFailedError('total_timeout', `The model did not finish within ${totalTimeoutMs} ms.`)
  abortController.signal.reason === 'idle_timeout'  → LlmCallFailedError('idle_timeout', `The model sent nothing for ${idleTimeoutMs} ms.`)
  otherwise → LlmCallFailedError('provider_error', `Could not reach the model provider: ${error.message}`)
```

`cutTextAfterLastBoundaryTag(text, tag)`:
`const lastIndex = text.lastIndexOf(tag); return lastIndex === -1 ? '' : text.slice(0, lastIndex + tag.length);`

`createOpenRouterLlmStreamClient()`:

```ts
return new OpenRouterLlmStreamClient({
  apiKey: serviceConfiguration.openRouterApiKey,
  fetchImplementation: fetch,
  ledger: new PostgresLlmCallLedger(),
  timerScheduler: realTimerScheduler,
  clock: systemClock,
  idleTimeoutMs: serviceConfiguration.llmIdleTimeoutMs,
  totalTimeoutMs: serviceConfiguration.llmTotalTimeoutMs,
  maxContinuations: serviceConfiguration.llmMaxContinuations,
  siteUrl: process.env.OPENROUTER_SITE_URL ?? 'https://unlovable.local',
  siteName: process.env.OPENROUTER_SITE_NAME ?? 'Unlovable',
});
```

## Edge cases

- **E1** A 4-byte emoji or a `é` arrives split across two network chunks →
  decoded once, correctly (R4).
- **E2** A JSON `data:` line arrives split across two chunks → joined before
  parsing, not counted as malformed (R4, R5).
- **E3** Provider sends only `: OPENROUTER PROCESSING` comments for longer than
  `totalTimeoutMs` → `total_timeout`, never hangs (R3).
- **E4** Provider answers `429 Too Many Requests` before streaming and a
  fallback model is set → one fallback attempt, ledger row shows the fallback
  model (R7, R11, R12).
- **E5** Provider fails after 300 characters were already streamed → no
  fallback; the original error is thrown (R11).
- **E6** `fallbackModel` equals `model` → no retry (R11).
- **E7** `length` cut with no boundary tag in the text yet → `truncated`
  (nothing complete to keep) (R9).
- **E8** `length` cut on the last allowed continuation → `truncated` (R9).
- **E9** Stream closes without `[DONE]` but with `finish_reason: "stop"` in the
  last chunk → success (R8).
- **E10** `[DONE]` arrives with no finish reason ever seen → `provider_error`
  "ended without a finish reason" (R10).
- **E11** Ledger insert throws (Postgres down) → caller still gets the model
  result (R13).
- **E12** `onTextDelta` handler throws (e.g. Redis publish bug) → the error
  propagates as-is (callers' publishers are "safely" wrappers and never throw; a
  throwing handler is a programming error that should surface) — documented,
  tested to propagate (R4).
- **E13** Usage arrives in several chunks (some providers) → summed (R12).
- **E14** The connection breaks after HTTP 200, partway through the body (not
  our abort) → the read-loop error goes through
  `convertAbortOrNetworkErrorIntoLlmFailure` like a `fetch` error:
  `provider_error` "Could not reach the model provider: …", eligible for the
  fallback when no text arrived, one `failed` ledger row (R11, R12).
- **E15** A continuation request fails (429, idle) before its own first delta →
  "has received first text" counts across the whole call, so no fallback; the
  original error is thrown with `continuationCount` 1 in the ledger (R9, R11).
- **E16** A usage-only final chunk with `"choices": []` parses as a chunk with
  empty delta, null finish reason and the usage (R12).
- **E17** An empty-string API key counts as missing (R1).
- **E18** The total timer fires during a continuation request → `total_timeout`;
  no timer stays pending after any success or failure (R2, R3).

## Test plan

TDD order: line reader and parser (pure) → fallback rule → client with scripted
fetch → ledger integration.

- **TP01** (R4, E1) Feeding the bytes of `"data: {\"a\":\"é\"}\n"` split inside
  the `é` returns one complete line with the right character → line equals
  expected ·
  `apps/code-generation-worker/src/features/llm/sse-line-reader.test.ts`
- **TP02** (R4, E2) A line split across three chunks and a `\r\n` ending come
  out as one line without `\r`; `finish()` returns a trailing partial line →
  lines match ·
  `apps/code-generation-worker/src/features/llm/sse-line-reader.test.ts`
- **TP03** (R5) Parser turns comments into `ignore`, `[DONE]` into `done`,
  broken JSON into `malformed`, an `error` object into `provider_error`, and a
  normal chunk into delta + finish reason + usage → parsed kinds match ·
  `apps/code-generation-worker/src/features/llm/openrouter-chunk-parser.test.ts`
- **TP04** (R10) Finish reasons map
  `stop/length/content_filter/error/other/null` to
  `stop/length/content_filter/error/unknown/null` → mapping matches ·
  `apps/code-generation-worker/src/features/llm/openrouter-chunk-parser.test.ts`
- **TP05** (R11, E5, E6) Fallback is allowed only for provider_error or
  idle_timeout before the first delta and with a different fallback model →
  booleans match the table ·
  `apps/code-generation-worker/src/features/llm/llm-model-fallback.test.ts`
- **TP06** (R1) Calling without an API key fails with `missing_api_key` and the
  scripted fetch receives no request → error reason and zero recorded requests ·
  `apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts`
- **TP07** (R4, R8, R14) A short reply that ends with `stop` returns the full
  text, forwards every delta in order with increasing chunk indexes, and the
  sent body has stream, usage, reasoning disabled and no max_tokens → result
  text, delta list, recorded request body ·
  `apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts`
- **TP08** (R8) A `stop` reply with only whitespace fails with `empty_response`
  → error reason ·
  `apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts`
- **TP09** (R2) The provider stops sending bytes and the manual timer scheduler
  fires the idle timer → `idle_timeout` ·
  `apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts`
- **TP10** (R3, E3) Keep-alive comments keep resetting the idle timer but the
  total timer fires → `total_timeout` ·
  `apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts`
- **TP11** (R5, E2) Two malformed lines inside a good stream are skipped and the
  reply still succeeds; 21 malformed lines fail with `provider_error` → result
  text / error reason ·
  `apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts`
- **TP12** (R6) A mid-stream `{"error":{"message":"Upstream overloaded"}}` fails
  with `provider_error` carrying that message → error message ·
  `apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts`
- **TP13** (R7, E4) A 503 answer with a 2 000-character body fails with
  `provider_error` whose message has `503` and only the first 500 body
  characters → message content and length ·
  `apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts`
- **TP14** (R9) A `length` cut in the middle of the second `<boltAction>` with
  boundary `</boltAction>` continues once: the second request ends with the kept
  text as assistant message and `CONTINUATION_PROMPT`, and the returned text is
  kept text + continuation → second request messages and final text ·
  `apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts`
- **TP15** (R9, E7, E8) A `length` cut without any boundary tag, a cut when the
  boundary tag is null, and a cut after `maxContinuations` continuations all
  fail with `truncated` → error reasons ·
  `apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts`
- **TP16** (R10, E10) `content_filter` fails with `content_filtered`; a stream
  that ends with `[DONE]` and no finish reason fails with the exact "ended
  without a finish reason" message → reasons and message ·
  `apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts`
- **TP17** (R8, E9) A stream whose last chunk has `finish_reason: "stop"` but no
  `[DONE]` line succeeds → result text ·
  `apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts`
- **TP18** (R11, E4) The primary model answers 429 before any text, the fallback
  model streams a good reply → result `modelUsed` is the fallback and the second
  request names the fallback model ·
  `apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts`
- **TP19** (R11, E5) The primary model fails after text was streamed → the
  original `provider_error` is thrown and only one request was made ·
  `apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts`
- **TP20** (R12, E13) After a successful call with one continuation the
  recording ledger holds exactly one row with summed tokens and cost,
  `continuationCount` 1, status `succeeded`, latency from the fake clock →
  ledger row ·
  `apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts`
- **TP21** (R12) A failed call writes one row with status `failed`, the failure
  reason and the model last tried → ledger row ·
  `apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts`
- **TP22** (R13, E11) A ledger that throws on insert does not change the
  returned result → result returned ·
  `apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts`
- **TP23** (R4, E12) An `onTextDelta` handler that throws makes the call fail
  with that same error → error identity ·
  `apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts`
- **TP24** (R15) A test log collector receives no field whose value contains the
  prompt text or the streamed text during a full successful call → no match
  found ·
  `apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts`
- **TP25** (R12) The Postgres ledger inserts a row that can be read back with
  the same values (skips when Postgres is unreachable) → row matches ·
  `apps/code-generation-worker/src/features/llm/llm-call-ledger-repository.integration.test.ts`

- **TP26** (R11, R12, E14) A body that breaks after a keep-alive fails with
  `provider_error` starting "Could not reach the model provider" and one failed
  ledger row; a `fetch` network error before any text retries once on the
  fallback model → error reason, message prefix, requested models ·
  `apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts`
- **TP27** (R9, R11, E15) A `length` cut, then a 429 on the continuation with a
  fallback model set → `provider_error`, two requests, ledger row `failed`,
  primary model, `continuationCount` 1 ·
  `apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts`
- **TP28** (R12, E16) A usage-only chunk with an empty `choices` list parses to
  `{ kind: 'chunk', textDelta: '', finishReason: null, usage }` → parsed value ·
  `apps/code-generation-worker/src/features/llm/openrouter-chunk-parser.test.ts`
- **TP29** (R1, E17) An empty-string API key fails with `missing_api_key` and no
  request → error reason, zero requests ·
  `apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts`
- **TP30** (R2, R3, E18) Keep-alives on a continuation request keep the idle
  timer reset until the total timer fires → `total_timeout`, two requests,
  `continuationCount` 1; `pendingTimerCount()` is 0 after a success, a failure
  and a missing key → error reason, pending timer counts ·
  `apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts`

To make TP24 possible, `OpenRouterLlmStreamClientDependencies` accepts an
optional `log` (defaults to `logGenerationPipelineEvent`); tests pass a
collecting logger.

## Out of scope

- Calling the client from the create, edit and repair processors — specs 06
  and 07.
- Deleting `features/codegen/openrouter.ts` and the non-streaming repair fetch
  in `sandbox-preview-runner.ts` — spec 99.
- Plan-pipeline LLM timeouts (LangChain) — spec 15.
- A price table, cost dashboards, Langfuse/Helicone tracing — later
  observability work.
- Prompt caching headers — later; prompt order in specs 06/07 already puts
  stable text first.

## Open questions

- **Q1** Should a fallback also be tried after `total_timeout` before the first
  delta? — default: no; a call that took the whole total budget should fail fast
  and let the turn report `llm_timeout` — blocks: nothing.
- **Q2** Spec 00's `OpenRouterLlmStreamClientDependencies` is owned here, but
  adding an optional `log` dependency is a local choice; no spec 00 change
  needed — default: optional `log` parameter — blocks: nothing.

- **Q3** An awaited `onTextDelta` that runs longer than `idleTimeoutMs` (today
  `openrouter.ts:136` awaits `sandboxPreview.syncXml` per delta) can fire a
  false `idle_timeout`, with no fallback because text already arrived. Pause the
  idle timer while the handler runs? — default: no change; the idle timer counts
  silence while the handler runs, and spec 06/07 handlers must stay fast (they
  publish to Redis) — blocks: nothing; no test row until decided.
- **Q4** `serviceConfiguration.openRouterApiKey` is `string | null`
  (`service-config.ts:129`), but `OpenRouterLlmStreamClientDependencies.apiKey`
  is `string | undefined`, so `createOpenRouterLlmStreamClient` does not type
  check as written. — default: widen the dependency to
  `apiKey: string | null | undefined` and treat `null`, `undefined` and `''` as
  missing (TP06, TP29 cover `undefined` and `''`) — blocks: nothing.

## Verification

```
bun test apps/code-generation-worker/src/features/llm
bunx turbo run check-types --filter=code-generation-worker
docker compose up -d postgres && bun test apps/code-generation-worker/src/features/llm/llm-call-ledger-repository.integration.test.ts
bunx turbo run lint --filter='!mobile' && bun run format:check && bunx turbo run check-types --filter='!mobile' && bun test && bunx turbo run build --filter='!mobile'
bash .claude/scripts/repo-checks.sh .claude/worktrees/001-architecture-revamp-05 <base-sha>
```

Bun services have no lint script, so lint does not cover
`apps/code-generation-worker`; say so in the report.

## How to write the code (beginner-friendly rules for this spec)

Follow `../coding-style.md`. For this spec in particular:

- Write the code so it reads like a first-year student's first project: one
  small class per file, long names (`resetIdleTimerBecauseBytesArrived`,
  `cutTextAfterLastBoundaryTag`, `convertAbortOrNetworkErrorIntoLlmFailure`), no
  clever one-liners.
- Keep `streamChatCompletion` as the short "table of contents": it calls private
  methods named after the steps above, each under 40 lines, each with a
  `// Step N:` comment.
- Use one `CallProgress` plain object to carry the running text and counters; do
  not spread state across many class fields.
- No generics, no stream combinators, no RxJS-like helpers: a plain `for await`
  loop over `response.body`.
- Every thrown error is an `LlmCallFailedError` with a sentence a user could
  read.
- Do not add validation beyond what is listed (no zod on provider chunks;
  `try`/`catch` around `JSON.parse` is enough).

## Learning note

Write `docs/learn/05-reliable-llm-stream-client.md`: what Server-Sent Events
look like on the wire (with a real three-line example), why a stream needs two
timers (idle vs total) drawn as a timeline, what `finish_reason` means and why
`length` is dangerous for XML, how continuation stitches text at the last
complete action, when the fallback model is used, and how to read an `llm_call`
row in `bun run --cwd packages/database db:studio`. Glossary: abort signal, idle
timeout, finish reason, continuation, ledger.
