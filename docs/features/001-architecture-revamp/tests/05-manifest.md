# Spec 05 test manifest — reliable LLM stream client

Worktree `../Unlovable-worktrees/001-architecture-revamp-05` · base `347f6ea` ·
snapshot `05-tests.sha` (16 files). Reference-implementation probe (throwaway,
deleted): all 51 tests green, so every red is a missing symbol, not a harness
bug.

- TP01 · R4 ·
  apps/code-generation-worker/src/features/llm/sse-line-reader.test.ts::TP01 a
  two-byte character split… / TP01 a four-byte emoji split… · green ·
  sse-line-reader module does not exist
- TP02 · R4 ·
  apps/code-generation-worker/src/features/llm/sse-line-reader.test.ts::TP02
  (three tests: CRLF split, several lines, finish) · green · sse-line-reader
  module does not exist
- TP03 · R4,R5,R6,R12 ·
  apps/code-generation-worker/src/features/llm/openrouter-chunk-parser.test.ts::TP03
  (seven tests: ignore, done, malformed, provider_error, chunk, usage, no cost)
  · green · chunk-parser module does not exist
- TP04 · R10 ·
  apps/code-generation-worker/src/features/llm/openrouter-chunk-parser.test.ts::TP04
  provider finish reasons map onto… · green · chunk-parser module does not exist
- TP05 · R11 ·
  apps/code-generation-worker/src/features/llm/llm-model-fallback.test.ts::TP05
  (four tests: retryable, after text, no/same fallback, other reasons) · green ·
  model-fallback module does not exist
- TP06 · R1 ·
  apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts::TP06
  calling without an API key fails… · green · OpenRouterLlmStreamClient export
  not found
- TP07 · R4,R8,R14 ·
  apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts::TP07
  a short stop reply… / request body and headers… / max_tokens is sent… · green
  · OpenRouterLlmStreamClient export not found
- TP08 · R8 ·
  apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts::TP08
  a stop reply containing only whitespace… · green · OpenRouterLlmStreamClient
  export not found
- TP09 · R2 ·
  apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts::TP09
  a provider that goes silent… · green · OpenRouterLlmStreamClient export not
  found
- TP10 · R3 ·
  apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts::TP10
  keep-alive comments reset the idle timer… · green · OpenRouterLlmStreamClient
  export not found
- TP11 · R5 ·
  apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts::TP11
  two malformed lines… / exactly 20… / more than 20… · green ·
  OpenRouterLlmStreamClient export not found
- TP12 · R6 ·
  apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts::TP12
  a mid-stream error object… · green · OpenRouterLlmStreamClient export not
  found
- TP13 · R7 ·
  apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts::TP13
  an HTTP 503 fails… · green · OpenRouterLlmStreamClient export not found
- TP14 · R9 ·
  apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts::TP14
  a length cut mid-action continues once… · green · OpenRouterLlmStreamClient
  export not found
- TP15 · R9 ·
  apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts::TP15
  (three tests: no boundary in text, null tag, after max continuations) · green
  · OpenRouterLlmStreamClient export not found
- TP16 · R10 ·
  apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts::TP16
  content_filter… / [DONE] and no finish reason… · green ·
  OpenRouterLlmStreamClient export not found
- TP17 · R8 ·
  apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts::TP17
  a stream that closes after a stop finish reason without [DONE]… · green ·
  OpenRouterLlmStreamClient export not found
- TP18 · R11,R12 ·
  apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts::TP18
  a 429 before any text retries once on the fallback model… · green ·
  OpenRouterLlmStreamClient export not found
- TP19 · R11 ·
  apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts::TP19
  a failure after text was streamed… · green · OpenRouterLlmStreamClient export
  not found
- TP20 · R12 ·
  apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts::TP20
  a successful call with one continuation writes one ledger row… · green ·
  OpenRouterLlmStreamClient export not found
- TP21 · R12 ·
  apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts::TP21
  a failed call writes one failed row… · green · OpenRouterLlmStreamClient
  export not found
- TP22 · R13 ·
  apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts::TP22
  ledger throws: result unchanged / original error through · green ·
  OpenRouterLlmStreamClient export not found
- TP23 · R4 ·
  apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts::TP23
  an onTextDelta handler that throws… · green · OpenRouterLlmStreamClient export
  not found
- TP24 · R15 ·
  apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts::TP24
  logs never contain prompt text or generated text · green ·
  OpenRouterLlmStreamClient export not found
- TP25 · R12,R13 ·
  apps/code-generation-worker/src/features/llm/llm-call-ledger-repository.integration.test.ts::TP25
  recorded call read back / failed call with null usage · green ·
  ledger-repository module does not exist (skips without Postgres)
- TP26 · R11,R12 ·
  apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts::TP26
  connection breaks mid-body… / network error before any text… · green ·
  OpenRouterLlmStreamClient export not found
- TP27 · R9,R11 ·
  apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts::TP27
  a continuation request that fails before its own text… · green ·
  OpenRouterLlmStreamClient export not found
- TP28 · R12 ·
  apps/code-generation-worker/src/features/llm/openrouter-chunk-parser.test.ts::TP28
  a usage-only final chunk… · green · chunk-parser module does not exist
- TP29 · R1 ·
  apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts::TP29
  an empty API key is treated as missing · green · OpenRouterLlmStreamClient
  export not found
- TP30 · R2,R3 ·
  apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts::TP30
  total timer bounds a continuation / no timer left pending · green ·
  OpenRouterLlmStreamClient export not found
