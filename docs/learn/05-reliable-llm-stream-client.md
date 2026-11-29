# 05 — Reliable LLM stream client

Feature `001-architecture-revamp`, spec 05. Code lives in
`apps/code-generation-worker/src/features/llm/`. Every code-writing model call
(create, edit, repair) goes through one class, `OpenRouterLlmStreamClient`,
behind the `LlmStreamClient` interface from spec 00.

## 1. The problem

The old client (`features/codegen/openrouter.ts`) had no timeout, never read
`finish_reason`, crashed the whole job on one bad JSON line, skipped mid-stream
error objects, used one hard-coded model, and recorded nothing about cost or
latency. A stuck provider blocked a worker forever; a reply cut off by the
length limit silently lost its last file.

## 2. Server-Sent Events on the wire

OpenRouter answers with `Content-Type: text/event-stream`. The body is plain
text, one event per `data:` line, events separated by a blank line:

```
: OPENROUTER PROCESSING

data: {"choices":[{"delta":{"content":"Hello"},"finish_reason":null}]}

data: {"choices":[{"delta":{"content":""},"finish_reason":"stop"}],"usage":{"prompt_tokens":12,"completion_tokens":3,"cost":0.0004}}

data: [DONE]
```

- Lines starting with `:` are comments (keep-alives). They carry no text but
  prove the connection is alive.
- Network chunks do not respect lines or even characters: a 4-byte emoji can be
  split across two chunks. `ServerSentEventLineReader` uses one streaming
  `TextDecoder` and a buffer, so it only ever hands out complete lines.
- `parseOpenRouterStreamLine` turns each line into `ignore`, `done`,
  `malformed`, `provider_error` or `chunk`. A malformed line is logged and
  skipped; more than 20 in one stream fails the call.

## 3. Two timers

```
time ─────────────────────────────────────────────────────────────▶
call start                                           totalTimeoutMs
│                                                                │
├─ idle ─┤  bytes! reset ├─ idle ─┤ bytes! reset ├─ idle ─┤ ...  │ ✗ total_timeout
         ▲               ▲                                       ▲
     keep-alive      keep-alive                        aborts even if keep-alives
                                                       keep coming
silent provider:  ├──── idleTimeoutMs ────┤ ✗ idle_timeout
```

- The **idle timer** restarts whenever any byte arrives. It catches a provider
  that went silent.
- The **total timer** starts once per call and covers every request, including
  continuations and the fallback attempt. It catches a provider that stays
  "alive" with keep-alives but never finishes.
- Both abort the request through an `AbortController`; the abort reason
  (`idle_timeout` / `total_timeout`) becomes the `LlmCallFailedError` reason.
- Timers come from an injected `TimerScheduler`, so tests fire them by hand
  (`ManualTimerScheduler`) instead of sleeping.

## 4. Finish reasons

`finish_reason` says why the model stopped:

| Finish reason       | Client result                                                      |
| ------------------- | ------------------------------------------------------------------ |
| `stop`              | success (fails `empty_response` if only whitespace)                |
| `length`            | continue (see below) or `truncated`                                |
| `content_filter`    | `content_filtered`                                                 |
| `error` / other     | `provider_error`                                                   |
| none before the end | `provider_error` "The model stream ended without a finish reason." |

`length` is dangerous for XML: the reply stops in the middle of a
`<boltAction>`, so the last file is half written and the artifact does not
parse.

## 5. Continuation

When a request sets `continuationBoundaryTag` (`</boltAction>` for create,
`</edit>` for edits), a `length` cut does not fail straight away:

1. Keep the text up to the end of the **last** copy of the tag (the last
   complete action). If there is none, fail with `truncated`.
2. Send a new request: the original messages + the kept text as an `assistant`
   message + `CONTINUATION_PROMPT` as a `user` message.
3. Append the continuation to the kept text. Repeat at most `maxContinuations`
   times.

Deltas already forwarded through `onTextDelta` are not taken back; callers parse
the returned text, which is always consistent.

## 6. Fallback model

If the first model fails with `provider_error` (HTTP 429/5xx, network error,
error object) or `idle_timeout` **before any text arrived**, and the request
names a different `fallbackModel`, the client logs `codegen.llm.fallback.used`
and retries once on the fallback model. After text has been streamed it never
switches: mixing two models' text would corrupt the artifact. `total_timeout`
never falls back (the budget is spent).

## 7. The `llm_call` ledger

Every `streamChatCompletion` call writes exactly one row, success or failure:
purpose, the model that produced the text (or the last one tried), prompt
version, status, finish reason, summed tokens and cost (`usage.cost` from
OpenRouter, else null), latency, time to first token, continuation count and
error message (`<reason>: <message>`). A failing insert is logged as
`codegen.llm.ledger.insert_failed` and never changes the call's result.

The insert is also bounded: the client waits at most `LLM_LEDGER_TIMEOUT_MS`
(default 2000 ms) for it, using the same injected timer scheduler as the idle
and total timers. If Postgres stops answering without refusing the connection,
the timer fires, the client logs `codegen.llm.ledger.insert_failed` with
`error: 'timeout'`, and the call still returns its result (or re-throws its
original error). The timer is cleared as soon as the insert finishes.

For a finish reason other than `stop`, `length` or `content_filter` (for example
`tool_calls`), the error message names the provider's own label, so
`error_message` reads
`provider_error: The model stopped with finish reason "tool_calls".`

To read rows: `bun run --cwd packages/database db:studio`, open `llm_call`, sort
by `created_at`. A row with `status = failed` and `error_message` starting with
`idle_timeout` means the provider went silent; `continuation_count > 0` means
the reply hit the length limit and was stitched.

Logs never contain prompt or generated text — only purpose, model, ids, counts
and reasons.

## Glossary

- **Abort signal** — the object `fetch` watches; calling `abort(reason)` on its
  controller stops the request and the body stream.
- **Idle timeout** — the longest silence allowed between two byte chunks.
- **Finish reason** — the provider's label for why generation stopped.
- **Continuation** — a follow-up request asking the model to carry on from the
  last complete action after a length cut.
- **Ledger** — the `llm_call` table: one row per model call, for cost and
  reliability tracking.
