# Review 05 — Reliable LLM stream client

Base 347f6ea · files 21 (5 modified, 16 untracked) · tier deep

Checks run in the worktree:

- `bun test apps/code-generation-worker/src/features/llm`: pass (53 tests, 0
  failures; the ledger integration test skips when Postgres is down)
- `bun test apps/code-generation-worker/src/config`: pass (8 tests)
- `bunx turbo run check-types --filter=code-generation-worker`: pass
- `bash .claude/scripts/repo-checks.sh <wt> 347f6ea`: `OK`
- Frozen test snapshot `05-tests.sha` (16 files): all hashes match, so no test,
  fixture or helper was edited after the TDD stage.
- Not run: the full CI chain (lint, format:check, build) and the Postgres-backed
  TP25 run. Bun services have no lint script, so lint does not cover
  `apps/code-generation-worker`.

## Findings

- **F1 · major · errors · confirmed** (lead verified: ledger awaited at
  `:544`/`:598` after `clearTimer` at `:102`; `PostgresLlmCallLedger` has no
  bound)
  `apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.ts:544`
  (also `:584`, `:598`, and the timer cleared at `:102`;
  `llm-call-ledger-repository.ts:38`) — intent: R13 says a ledger problem must
  never change the call's outcome, and the worker rule says every outside call
  has a timeout. · failure: the ledger insert is awaited before the result is
  returned or the error is re-thrown. It runs after the total timer has been
  cleared, and nothing else limits how long it can take. `@repo/database` builds
  its `pg.Pool` without `connectionTimeoutMillis`
  (`packages/database/src/client.ts`), and the default of 0 means no timeout.
  Suppose the Postgres host stops answering without refusing connections, for
  example a network partition or a paused container. A create call that streamed
  a complete reply then stays in `recordSucceededCall` until the OS gives up on
  the TCP connect, which takes minutes. Caller lock or lease timers can run out
  during that wait, and the finished reply never reaches the caller. Only an
  `ECONNREFUSED` error fails fast, and that is the only case TP22 tests. · fix:
  limit the ledger write. One way is a `Promise.race` against a `timerScheduler`
  timer, using a new `LLM_LEDGER_TIMEOUT_MS` value in `service-config.ts` (2000
  ms is a reasonable default). On timeout, log
  `codegen.llm.ledger.insert_failed` with `error: 'timeout'`. Add a test with a
  ledger whose promise never settles: once the manual timer fires, the call must
  still return its result. → fixed in
  apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.ts:637
  (race at :637, timer cleared :646, wiring :720; config
  apps/code-generation-worker/src/config/service-config.ts:88) (test:
  apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.review-05.test.ts::a
  ledger insert that never settles does not hold back a successful result; also
  ::…the original failure, ::a fast ledger insert leaves no ledger timer behind
  and logs no failure;
  apps/code-generation-worker/src/config/service-config.llm-client.test.ts::a
  zero or non-numeric ledger timeout is rejected naming the variable)

- **F2 · major · tests · confirmed** (lead verified: no test names
  `OPENROUTER_SITE_*`; list at `service-config.test.ts:10-37` lacks both).
  Fixer: prefer a new test file over editing frozen `service-config.test.ts`
  `apps/code-generation-worker/src/config/service-config.ts:79-80`, `:136-137` —
  intent: adding `OPENROUTER_SITE_URL` and `OPENROUTER_SITE_NAME` to the config
  is new behaviour (decisions.md § Spec 05 records this gap and asks the review
  to close it). The Definition of done requires a test that fails without the
  change. · failure: no test checks the defaults (`https://unlovable.local`,
  `Unlovable`), that a blank value falls back to the default, or that
  `createOpenRouterLlmStreamClient` (`openrouter-llm-stream-client.ts:656-657`)
  passes them into the attribution headers. Both names are also missing from the
  hardcoded `configurationVariableNames` list at `service-config.test.ts:10-30`.
  TP22 is meant to guard the `.env.CodeGeneration.example` and `turbo.json`
  entries, so deleting either entry would go unnoticed. A typo in either
  default, or wiring `siteName` into `siteUrl`, would also pass every test. ·
  fix: add a service-config test row for the two defaults, the blank-to-default
  case and an override, and add both names to `configurationVariableNames`. This
  changes a frozen test file outside spec 05's snapshot, so record it in
  decisions.md, or add a new test file beside the existing one. → fixed in
  apps/code-generation-worker/src/config/service-config.llm-client.test.ts:27
  (new file; frozen service-config.test.ts untouched) (test:
  apps/code-generation-worker/src/config/service-config.llm-client.test.ts::an
  empty environment gives the attribution and ledger-timeout defaults, ::blank
  values fall back to the defaults, ::overrides are kept as given, each in its
  own field, ::every LLM client variable is listed in
  .env.CodeGeneration.example and turbo.json). Red shown by mutating
  defaults/turbo/env entries.

- **F3 · minor · correctness**
  `apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.ts:460`,
  `:257` — intent: the spec algorithm says to throw
  ``provider_error `The model stopped with finish reason "<raw>".` `` for any
  finish reason other than stop, length or content_filter, so the provider's own
  label shows up in the error and the ledger. · failure: `handleLine` keeps only
  the mapped value (`mapOpenRouterFinishReason`), and
  `convertUnusableFinishReasonIntoLlmFailure` formats that mapped value. A
  provider that ends with `finish_reason: "tool_calls"` or `"max_tokens"`
  therefore produces `The model stopped with finish reason "unknown".` and a
  ledger `error_message` of `provider_error: ... "unknown"`. The raw label is
  lost, which makes a misconfigured model hard to diagnose. · fix: also store
  the raw finish-reason string in `streamState`/`StreamOutcome`, use it in the
  message, and keep the mapped value for the control flow. → fixed in
  apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.ts:267
  (raw stored :481) (test:
  apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.review-05.test.ts::finish_reason
  "tool_calls" is named in the error and the ledger row)

- **F4 · minor · blast radius** `apps/web/next-env.d.ts:3` — intent: this is a
  generated file (CLAUDE.md § Generated files) and has nothing to do with
  spec 05. · failure: a local `next build` switched
  `./.next/dev/types/routes.d.ts` to `./.next/types/routes.d.ts`. Committing it
  adds noise to an LLM-client PR and flips back on the next `next dev`. · fix:
  `git -C <wt> checkout 347f6ea -- apps/web/next-env.d.ts` before committing. →
  fixed in apps/web/next-env.d.ts:3 (restored from 347f6ea; no longer in git
  status) (test: none, generated file)

- **F5 · minor · tests**
  `apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.test.ts:576`,
  `:589` — intent: the test rules say to assert what a caller can observe and
  never to assert that a fake was called. · failure: both TP22 tests check
  `failingLedger.insertAttempts` toBe(1), which counts calls on a fake rather
  than checking an outcome. The log line `codegen.llm.ledger.insert_failed`
  (already checked at `:577`) is the observable signal. · fix: drop the
  `insertAttempts` assertions, keep the log-stage assertion, and add the same
  log-stage assertion to the failure-path test at `:581`. This is a frozen file,
  so record the change in decisions.md. → not fixed: skipped by lead instruction
  (would edit the frozen openrouter-llm-stream-client.test.ts).

## Checked and fine

- Spec coverage: R1–R15 are all built (missing or empty key with no request,
  idle and total timers with keep-alive reset, the line reader with UTF-8 split
  across chunks, malformed-line cap above 20, mid-stream error object, HTTP
  preview capped at 500 characters, empty_response, continuation from the last
  boundary tag with `CONTINUATION_PROMPT`, content_filter and
  missing-finish-reason messages, fallback only before the first delta, one
  ledger row per call with summed usage, ledger failure logged, exact request
  body and headers, no text in logs). Every TP01–TP30 row has a test that checks
  behaviour. All 8 fixtures and 3 helpers listed in Changes are present. Nothing
  out of scope was built: `openrouter.ts` and the repair fetch are untouched,
  and no processor calls the client yet.
- Correctness: the total timer is set once and checked before every continuation
  or fallback request. The abort reason comes from `signal.reason`, so if both
  timers fire, the first reason wins. Every exit path clears both timers (TP30).
  An error thrown by `onTextDelta` is re-thrown unchanged (TP23). A failure
  during a continuation does not trigger the fallback (TP27).
  `bodyIterator.return?.()` short-circuits correctly. The fallback resets
  `lastFinishReason`. Usage sums handle null correctly.
- Layers: the worker feature layout matches the spec (config → client → parser
  and reader → repository). Env values are read only in `service-config.ts`
  (zod) and are not inlined. `logGenerationPipelineEvent` is reused. The lazy
  `@repo/database` import is recorded in decisions.md.
- Errors and validation: every failure the client throws is an
  `LlmCallFailedError` with a readable sentence. Network errors and errors while
  reading the body go through `convertAbortOrNetworkErrorIntoLlmFailure`. The
  parser catches `JSON.parse` errors. No error is swallowed except the ledger
  write, which is deliberate and logged.
- Security and tenancy: the API key appears only in the `Authorization` header
  and is never logged. Log fields contain only purpose, model, ids, counts and
  reasons, as TP24 checks. This change adds no entry points.
- Data: no migration. The insert matches the `llm_call` columns from spec 00
  (`packages/database/src/schema/projects.ts:202`) and is written once per call,
  with no queries in loops.
- Blast radius: the spec 00 stub export `createOpenRouterLlmStreamClient` keeps
  its signature and has no callers outside `features/llm`. `LlmStreamClient` and
  `llm-types.ts` are unchanged. The `turbo.json` globalEnv and
  `.env.CodeGeneration.example` entries were added together.
- Repo checks: `repo-checks.sh` prints `OK`.
- Docs: `docs/learn/05-reliable-llm-stream-client.md` covers the SSE wire
  format, the two-timer timeline, finish reasons, continuation, fallback, how to
  read the ledger in db:studio, and the glossary. It matches the code.

## Result

Findings: blocker 0 · major 2 (F1 fixed, F2 fixed) · minor 3 (F3 fixed, F4
fixed, F5 open — needs a frozen-test edit; not a merge blocker). Fixer added
`service-config.llm-client.test.ts` and
`openrouter-llm-stream-client.review-05.test.ts` (8 red before fix, 9 green
after). Lead re-read the fixer hunks: ledger race + `finally` clearTimer, raw
finish reason, config/env/turbo wiring — sound.

Verify (inside worktree, after fixes):

- `bunx turbo run lint --filter='!mobile'` → pass (Bun services have no lint
  script; `apps/code-generation-worker` not covered)
- `bun run format:check` → fail (45 files, all pre-existing from base / frozen
  tests; every spec-05 changed or new file passes `prettier --check`)
- `bunx turbo run check-types --filter='!mobile'` → pass
- `bun test` → fail (213 pass, 1 fail; failures are spec-00
  `migrations.integration.test.ts` TP05/TP38 timing out at 5 s against local
  Postgres and flaky `declared-dependencies` timeouts — no `packages/` file
  changed by spec 05; same pre-existing issue logged under specs 00/07).
  `bun test apps/code-generation-worker` → pass (103 tests)
- `bunx turbo run build --filter='!mobile'` → pass
- `repo-checks.sh <wt> 347f6ea` → OK
- `guard-paths.sh frozen <wt> tests/05-tests.sha` → OK
- `bunx turbo run check-types lint --filter=mobile` → not run (no mobile change)
- `bunx knip` → not run (report-only)

Ready: yes
