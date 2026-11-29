# Review 15 — Plan worker reliability

Base 347f6eaeafcb4a2025043034216c9428aeb47269 · files 18 (4 modified, 3 deleted,
11 added) · tier standard

## Findings

- **F1 · major · errors** — **confirmed** (lead): `onJobDeadLettered` awaits
  `loadProductionPlanJobDependencies()` before `createPlanDeadLetterHandler`'s
  own `try`, so an import/env failure escapes the handler spec R6 says never
  throws.
  `apps/plan-generation-worker/src/features/plans/worker/plan-job-consumer.ts:143-146`
  — intent: production dependencies load lazily so importing the consumer in a
  test opens no Postgres or Redis, and the dead-letter handler "never throws"
  (spec Changes 10). · failure: `await loadProductionPlanJobDependencies()` runs
  outside the dead-letter handler's `try/catch`, and nothing loads it at
  startup. With `DATABASE_URL` unset (`assertRequiredSecretsArePresent` is still
  a no-op stub), the service boots and logs `worker.start`. Each job's
  `handleJob` then rejects when `import('./plan-job-dependencies')` hits
  `@repo/database`'s `throw new Error('DATABASE_URL is required…')`, so the job
  is retried 3 times and dead-lettered. `onJobDeadLettered` rejects the same way
  before reaching its `try`. The plan stays `queued` with no `error` event, and
  the config error only appears as per-job noise. At base, this import chain
  crashed the process at boot. · fix: in `startPlanJobConsumer`, resolve the
  dependencies once before `createConsumer(…)` through an injectable second
  parameter, e.g. `loadDependencies = loadProductionPlanJobDependencies`. Pass
  the resolved object to `createPlanJobHandler` / `createPlanDeadLetterHandler`,
  so a missing config fails `start()`. TP10/TP17 then pass the harness
  dependencies. If lazy loading is kept, at least move the load inside the
  dead-letter handler's `try/catch` so it cannot throw. → fixed in
  apps/plan-generation-worker/src/features/plans/worker/plan-job-consumer.ts:128
  (`createLazyPlanDeadLetterHandler`; loader injected as
  `startPlanJobConsumer`'s optional 2nd param at :149; a load failure logs
  `worker.job.dead_letter_record_failed` and resolves; lazy load kept;
  `handleJob` still rejects so the queue retries) (test:
  apps/plan-generation-worker/src/features/plans/worker/plan-job-consumer.review.test.ts::a
  dead-lettered job is only logged, not thrown, when the worker dependencies
  cannot load, ::a dead-lettered job fails its plan through the dependencies the
  consumer was started with, ::starting the consumer does not load the worker
  dependencies). Red before fix (2 fail), green after.

- **F2 · major · security** — **dropped — spec decision, not a code defect**
  (lead): spec 15 Q4 defaults to "keep raw text (today's behaviour)" and frozen
  TP14 asserts the raw text reaches the client. Changing it means amending the
  spec. Carried to the PR body as an open risk for spec 14 (security) / spec 99
  to map DB and timeout errors to a generic message.
  `apps/plan-generation-worker/src/features/plans/worker/plan-job-processor.ts:163-168`
  (with `plan-job-failure.ts:39-46`) — intent: a stage error fails the plan and
  tells the client with one `error` event. · failure: the `catch` also catches
  repository errors from `save…WhileRunning` /
  `markPlanAsCompletedWhileRunning`, and the raw `error.message` goes to
  `prompt_plan.error_message` and the client WebSocket event. Example: Postgres
  drops after the claim, `saveQueryValidationWhileRunning` throws
  `connect ECONNREFUSED 10.0.3.17:5432`, and the browser gets the internal DB
  host and port. TP14 (`plan-job-processor.test.ts:338-356`) now asserts that
  the raw driver text `'Connection terminated unexpectedly'` reaches the client,
  which locks the leak in. The old `runtime.ts:16` did the same, but this diff
  adds the test that keeps it. · fix: keep stage-error text (spec Q4) but map
  repository/driver failures to a user sentence. For example, wrap the
  `…WhileRunning` calls so their errors become
  `new Error('Plan generation failed.')` with the raw text logged under
  `worker.db.*.failed`. Change TP14 to assert the generic message and add a
  log-side check. → not fixed: dropped by lead (spec 15 Q4 + frozen TP14); open
  risk carried to PR body.

- **F3 · major · blast radius** — **confirmed** (lead):
  `RedisStreamJobConsumer.start()` is spec 01's `NotImplementedYetError` stub in
  this branch and the base `startPlanJobConsumer` ran the legacy BLPOP loop.
  With 15 merged alone, `void startPlanJobConsumer()` in `index.ts` rejects
  unhandled and no plan is consumed. Fix is merge-order documentation (15 lands
  after 01; legacy feed retired by 13), not a code change: TP17 requires the
  start rejection to propagate.
  `apps/plan-generation-worker/src/features/plans/worker/plan-job-consumer.ts:124,153`
  (+ deleted `worker/runtime.ts`) — intent: replace the spec 00 stub with the
  durable consumer and retire the BLPOP loop. · failure: in this branch
  `RedisStreamJobConsumer.start()` is still spec 01's stub
  (`packages/durable-job-runtime/src/redis-stream-job-consumer.ts:11` throws
  `NotImplementedYetError`). `apps/plan-generation-worker/src/index.ts:14` calls
  `void startPlanJobConsumer()`, so on boot `start()` rejects with nothing to
  handle it and Bun exits. The backend still pushes `plans:requests` →
  `plans:workers` until T13, and nothing reads `plans:workers` any more. If T15
  merges before T01 and T13, the plan worker crash-loops and no plan is ever
  generated. That breaks D3 ("keeps `main` runnable after every merge") and the
  workflow line "merge order inside wave 1 does not matter". This is the same
  situation as the spec 08 DISPUTE in `decisions.md`. · fix: record a hard merge
  dependency (T15 after T01 and T13) in the PR body and `progress.md`. Or, if
  T15 must be mergeable alone, keep `startPlanJobConsumer` from rejecting on
  `NotImplementedYetError` (log `worker.not_implemented_yet` and return, per D3)
  and test that path. → not fixed (by design): TP17 requires start rejection to
  propagate. Merge order recorded in
  docs/features/001-architecture-revamp/decisions.md "## Spec 15 · review
  (2026-11-28)" (after 01, with/after 13).

- **F4 · minor · spec**
  `apps/plan-generation-worker/src/features/plans/plan-generation-config.ts:10`
  (removed lines) — intent: tidy up a constant only `runtime.ts` used. ·
  failure: spec Changes 1 says "add the constants above (keep existing ones)".
  `apps/docker/env/.env.PlanGeneration.example:15` still documents
  `REDIS_RETRY_MS` for this service, and wave-1 rules forbid editing
  `.env*.example`, so the example now lists a variable the service ignores. ·
  fix: keep `REDIS_RETRY_MS` until T99, or add the `.env.PlanGeneration.example`
  cleanup to T99's list in `progress.md`. → fixed in
  apps/plan-generation-worker/src/features/plans/plan-generation-config.ts:14:
  `REDIS_RETRY_MS` restored (spec Changes 1 "keep existing ones"); the example
  file was not edited because workflow.md forbids wave-1 `.env*.example` edits.
  No test: constant restore, no behaviour change.

- **F5 · minor · tests**
  `apps/plan-generation-worker/src/features/plans/worker/__tests__/in-memory-plan-job-repository.ts:72`
  — intent: the fake applies "the same transition rules" as the Postgres
  repository (spec Changes 13). · failure: a row in `saved` returns
  `'already_finished'` from the fake.
  `PostgresPlanJobRepository.markPlanAsRunningIfStillWaiting`
  (`plan-job-repository.ts:75-78`) throws `PermanentJobFailure` instead. A
  processor test seeding `saved` would pass as `replay_skipped`, while
  production dead-letters the job. · fix: in the fake, return
  `'already_finished'` only for `completed`/`failed` and throw
  `PermanentJobFailure` for any other non-claimable status, the same as the SQL
  path. → not fixed: the fake in `__tests__/` belongs to the TDD-frozen test
  files; left per lead.

- **F6 · minor · tests**
  `apps/plan-generation-worker/src/features/plans/worker/plan-job-consumer.test.ts:72-84`
  — intent: prove the envelope → `PlanWorkerJob` mapping (TP08). · failure: the
  test asserts on `repository.claimedJobs`, a log of arguments passed to the
  fake. `.claude/rules/tests.md` says "never assert that a mock was called";
  observable state is the row's `workerId` and the `claimed` event. · fix:
  assert `row('plan-1').workerId === 'plan-host-a-1'` and the `claimed` event's
  `jobId`/`workerId`. Keep the call-log check only for `assignedAt`, which
  nothing else observes, and say so in a comment. → not fixed: frozen test file;
  left per lead.

- **F7 · minor · style**
  `apps/plan-generation-worker/src/features/plans/prompt-analysis/openrouter-prompt-analysis-model.ts:49-51`
  — intent: rename a timeout that happens while the stream is opening. ·
  failure: uses a `.catch(...)` promise chain. `coding-style.md` §3 says
  "`async`/`await` with `try`/`catch`. No `.then()` chains." · fix:
  `let chunks; try { chunks = await super.stream(…) } catch (error) { throw describeTimeout(error, timeout); }`.
  → fixed in
  apps/plan-generation-worker/src/features/plans/prompt-analysis/openrouter-prompt-analysis-model.ts:58
  (style only; existing model.test.ts still passes).

- **F8 · minor · style**
  `apps/plan-generation-worker/src/features/plans/prompt-analysis/openrouter-prompt-analysis-model.ts:38,47,64`
  — intent: exported model API. · failure: `createQueryModel()` and the
  `invoke`/`stream` overrides have no explicit return types. The spec contract
  pins `createQueryModel(): OpenRouterChatModelWithRequestTimeout`, and
  `coding-style.md` §3 requires explicit return types on exported functions. ·
  fix: add `: OpenRouterChatModelWithRequestTimeout` to `createQueryModel`, and
  the base return types (`Promise<AIMessageChunk>`,
  `Promise<IterableReadableStream<AIMessageChunk>>`) to the overrides. → fixed
  in
  apps/plan-generation-worker/src/features/plans/prompt-analysis/openrouter-prompt-analysis-model.ts:39,51,74
  (types only; check-types pass).

- **F9 · minor · style**
  `apps/plan-generation-worker/src/features/plans/worker/plan-job-processor.ts:1`
  — intent: a self-explanatory recipe module. · failure: the file starts
  straight with imports and has no header comment saying what the file does and
  who calls it (`coding-style.md` §2). The same applies to
  `plan-job-failure.ts:1`, whose only comment is the function doc. · fix: add a
  2–3 line header at the top of each new file. → fixed in
  apps/plan-generation-worker/src/features/plans/worker/plan-job-processor.ts:1
  and
  apps/plan-generation-worker/src/features/plans/worker/plan-job-failure.ts:1
  (comments only).

- **F10 · minor · tests**
  `apps/plan-generation-worker/src/features/plans/worker/plan-job-processor.test.ts:20`
  (and every test in `plan-job-consumer.test.ts`,
  `plan-job-repository.integration.test.ts`, `model.test.ts`) — intent: tests
  that read like stories. · failure: no test body has the `// Arrange` /
  `// Act` / `// Assert` sections that `coding-style.md` §8 requires. · fix: add
  the three section comments. The files are TDD-frozen, so note this as deferred
  in the PR body if they cannot be edited. → not fixed: test files are
  TDD-frozen; defer to PR body (the new plan-job-consumer.review.test.ts uses
  Arrange/Act/Assert).

- **F11 · minor · docs**
  `docs/learn/15-plan-worker-on-a-durable-queue.md:95-106` — intent: beginner
  learning note. · failure: `coding-style.md` §10 asks for a glossary of new
  words (consumer group, pending entry, ack, lease, dead letter, idempotent) and
  a step-by-step walk-through of one job. The note has neither; §3 explains
  idempotent inline only. · fix: add a short "Walk-through of one job" section
  (envelope → claim → stages → ack) and a glossary. → fixed in
  docs/learn/15-plan-worker-on-a-durable-queue.md:84 (§6 walk-through) and :106
  (§7 glossary).

## Checked and fine

- Spec coverage — R1–R9 built as specified; TP01–TP17 each have tests that
  assert observable behaviour; Q5 default (`saved` → `PermanentJobFailure`) and
  Q6 (`validation.ts:102`, `meaning.ts:146` rethrow non-parse errors) honoured;
  nothing out of scope (design-doc LLM untouched).
- Correctness — forward-only `WHERE status …` clauses match the spec SQL;
  claim/replay/missing paths, stage-catch, `…WhileRunning` false-return path,
  and TP12 "no second error event" logic are right. A probe confirmed `invoke`
  and `stream` both abort and surface
  `OpenRouter request aborted: no answer within the 50 ms timeout.` Caller
  `timeout` overrides the default.
- Layers — worker split config → consumer → processor → repository → events
  follows CLAUDE.md § Layers; collaborators injected via `PlanJobDependencies`;
  `publishSafely`, `logGenerationPipelineEvent`, `PermanentJobFailure`, queue
  constants reused.
- Data — no schema or migration change; every new query filters by primary key
  `prompt_plan.id`; no queries in loops.
- Blast radius — no remaining importer of `runtime.ts`, `processor.ts`,
  `repository.ts`, `startWorker`, `processJob` or `REDIS_RETRY_MS` in
  TypeScript; `createQueryModel` call sites (`validation.ts:81`,
  `meaning.ts:56,90,124`) unchanged and type-check.
- Repo checks — `bash .claude/scripts/repo-checks.sh <wt> 347f6ea` → `OK`.
- Commands run — `bunx turbo run check-types --filter=plan-generation-worker`
  pass; `bun test apps/plan-generation-worker` 49 pass / 0 fail (Postgres
  reachable, so TP11/TP15 ran); `bunx prettier --check` on changed paths pass.
  Not run: full CI verify (lint/build/root `bun test`), out of review scope; Bun
  services have no lint script.

## Result

Findings: 0 blockers · 3 majors (F1 confirmed → fixed; F2 dropped — spec Q4
default keeps raw error text and frozen TP14 asserts it, carried as an open risk
for spec 14/99; F3 confirmed → resolved by merge-order note in `decisions.md` §
Spec 15 · review) · 8 minors (F4, F7, F8, F9, F11 fixed; F5, F6, F10 left —
frozen test files).

Fixer added `worker/plan-job-consumer.review.test.ts` (3 tests; 2 red before the
F1 fix, all green after). Lead re-read the `startPlanJobConsumer` /
`createLazyPlanDeadLetterHandler` hunk: loader injectable, lazy load kept,
dead-letter path catches load failure.

Verify (in worktree, 2026-11-28):

- lint `bunx turbo run lint --filter='!mobile'` — pass (Bun services have no
  lint script; not covered)
- format `bun run format:check` — fail: 45 files, all pre-existing
  (`.claude/**`, spec 00 tests, feature docs); none from spec 15.
  `prettier --check apps/plan-generation-worker docs/learn/15-*.md` — pass
- types `bunx turbo run check-types --filter='!mobile'` — pass
- owned tests `bun test apps/plan-generation-worker` — pass (52 pass, 0 fail,
  Postgres reachable so TP11/TP15 ran)
- root `bun test` — fail/hung: timeouts in
  `packages/database/src/migrations.integration.test.ts` (TP38, TP06),
  `packages/project-revisions/src/declared-dependencies.test.ts` (TP19), then
  hung in `apps/code-generation-worker/src/features/entry-point-stubs.test.ts`;
  stopped after ~10 min. None in spec 15 paths; not compared against base.
- build `bunx turbo run build --filter='!mobile'` — pass (6/6)
- repo checks `repo-checks.sh <wt> 347f6ea` — OK
- frozen guard `guard-paths.sh frozen <wt> tests/15-tests.sha` — OK
- `bunx knip` — not run (report-only)

Merge note: spec 15 must merge after spec 01 and with/after spec 13 (see F3).

Ready: yes
