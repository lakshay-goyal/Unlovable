# Review 06 — Create-generation worker on the durable queue

Base 347f6ea · files 15 (3 modified, 12 new incl. 3 fixtures, 4 test helpers, 1
learning note) · tier deep

Checks run in worktree `../Unlovable-worktrees/001-architecture-revamp-06`:

- `bun test apps/code-generation-worker/src/features/codegen` — pass (46/46)
- `bun test apps/code-generation-worker` — pass (87/87, includes
  `entry-point-stubs.test.ts`, which imports the changed consumer)
- `bun test …/create-job-repository.integration.test.ts` — pass (3/3, Postgres
  was reachable, so the tests ran instead of skipping)
- `bunx turbo run check-types --filter=code-generation-worker` — pass
- `bash .claude/scripts/repo-checks.sh <wt> 347f6ea` — `OK`
- Full CI chain (lint / format:check / all check-types / root `bun test` /
  build) — not run (outside review scope). Lint does not cover
  `apps/code-generation-worker` because Bun services have no lint script.

## Findings

- **F1 · blocker · correctness**
  `apps/code-generation-worker/src/features/code-generation/create-job-processor.ts:401-417`
  (also `:449-457`, and `codegen-job-consumer.ts:83-102`)
  - **Intent:** "commit → mark turn completed → publish → enqueue". A crash or
    infrastructure error is supposed to re-deliver the job, and the retry
    finishes the work (header comment `:7-8`; rule "a crash path never leaves a
    row `running` forever").
  - **Failure:** the turn is the replay gate, but it is written _before_ the
    legacy row. Suppose `markTurnAsCompleted` succeeds (`:401`) and then
    `markCodeGenerationAsCompleted` throws (`:415`, a Postgres blip). The error
    reaches the `catch` at `:126`. `mapCreateJobErrorToTurnFailure` returns
    `null`, so the error is rethrown and the job is retried. On retry,
    `markTurnAsRunningIfStillQueued` returns `already_finished`, so `:143-146`
    logs `replay_skipped` and returns. The `code_generation` row stays
    `running`, and `revision_committed`, `turn_completed` and legacy `completed`
    are never published. The apply `preview.ensure` is never enqueued. The web
    playground spins until the spec 16 reaper marks a _successful_ generation
    `failed / stale_job` 45 min later. A process crash in the same window (after
    `:401`, before `:436`) has the same result. The failure path has the same
    order: `markTurnAsFailed` (`:449`) runs before `markCodeGenerationAsFailed`
    (`:454`), so a throw there leaves the row `running` with no legacy `error`.
    The dead-letter handler (`codegen-job-consumer.ts:83` before `:99`) also has
    it.
  - **Fix:** make the turn update the last durable write in each path. Mark the
    `code_generation` row completed or failed first, then the turn; these writes
    are conditional, so re-running them is harmless. Alternatively, on
    `already_finished`, when the turn is `completed` with a `resultRevisionId`,
    re-run the finish steps: conditional row update, re-publish, re-enqueue with
    dedupe. Amend spec 06 § Decisions "Ordering" and the algorithm in the same
    PR, and add a processor test where `markCodeGenerationAsCompleted` throws
    once and the retry still leaves the row `completed`.
  - → fixed in
    `apps/code-generation-worker/src/features/code-generation/create-job-processor.ts:404`
    (success: row before turn) and
    `apps/code-generation-worker/src/features/code-generation/create-job-processor.ts:453`
    (failure: row before turn), header comment
    `apps/code-generation-worker/src/features/code-generation/create-job-processor.ts:7-10`
    (test:
    `apps/code-generation-worker/src/features/code-generation/create-job-processor.review.test.ts::review 06 F1: the turn is the last durable write > a row-completed write that throws once is finished by the retry…`
    and `…> a row-failed write that throws once is finished by the retry…`).
    Dead-letter handler order unchanged per lead verification. Spec 06 §
    Decisions "Ordering" not amended (fixer may not edit the spec) — lead to
    amend.

- **F2 · major · correctness**
  `apps/code-generation-worker/src/features/code-generation/create-job-processor.ts:449-477`
  - **Intent:** `failCreateTurnWithReason` fails the turn and announces the
    failure.
  - **Failure:** the boolean from `markTurnAsFailed` (and from
    `markCodeGenerationAsFailed`) is ignored, so `turn_failed` and legacy
    `error` are always published.
    - **Scenario A:** the lease is lost mid-stream and another worker reclaims
      the job. Both attempts see `already_running`. Worker A commits and
      completes the turn. Worker B's model call then times out, so B's
      `markTurnAsFailed` returns `false` (turn already `completed`). B still
      publishes `turn_failed { reason: 'llm_timeout' }` and legacy `error` after
      A's `completed`, and the web playground shows an error for a finished
      generation.
    - **Scenario B:** the reaper has already failed the turn (`stale_job`) and
      published its own events. The LLM then times out, and the user gets a
      second `turn_failed` whose reason contradicts the stored one.
    - The dead-letter handler in this same diff guards exactly this case
      (`codegen-job-consumer.ts:88-94`, TP24); the processor does not.
  - **Fix:** if `markTurnAsFailed` returns `false`, log
    `codegen.create.turn_no_longer_running` and return without publishing. Add a
    processor test with a `completed` turn whose model call fails, asserting no
    `turn_failed`/`error`. Amend the spec's `failTurn` algorithm.
  - → fixed in
    `apps/code-generation-worker/src/features/code-generation/create-job-processor.ts:457-470`
    (test:
    `apps/code-generation-worker/src/features/code-generation/create-job-processor.review.test.ts::review 06 F2: a turn that is no longer running is not announced as failed > a turn completed by another attempt whose model call then fails publishes no turn_failed and no error`,
    plus
    `…> a turn the reaper already failed whose model call then fails publishes no second turn_failed`).
    Spec `failTurn` algorithm not amended (fixer may not edit the spec) — lead
    to amend.

- **F3 · major · errors**
  `apps/code-generation-worker/src/features/code-generation/codegen-job-consumer.ts:79-82`
  (published at `:103-123`)
  - **Intent:** tell the user that the job was given up on.
  - **Failure:** `input.errorMessage` is the raw last handler error. Per R14,
    only infrastructure errors reach the dead letter, so this is usually a
    driver message such as `connect ECONNREFUSED 10.0.3.4:5432` or a drizzle SQL
    error. It is stored in `turn.error_message` and
    `code_generation.error_message`, and pushed to the browser in
    `turn_failed.message` and legacy `error.message`. That leaks internal hosts
    and SQL to callers.
  - **Fix:** publish and store a fixed user sentence, for example
    `This generation failed after several attempts. Please try again.`. Log the
    raw `errorMessage` (truncated) in
    `codegen.consumer.dead_letter.marked_failed`. This conflicts with spec 06's
    algorithm line `message = \`This job failed too many times:
    ${errorMessage}\`` and with frozen TP21 (`DEAD_LETTER_MESSAGE`), so amend
    both together.
  - → not fixed: downgraded to minor and deferred to a spec amendment (Q10) by
    lead verification; frozen TP21 requires current behaviour.

- **F4 · major · tests**
  `apps/code-generation-worker/src/features/code-generation/create-job-processor.ts:340-349`
  - **Intent:** E8: when the starter folder is missing, publish a warn
    `stage_log` `starter.merge.starter_missing`.
  - **Failure:** this added behaviour has no test. Nothing in
    `create-job-processor.test.ts` or `starter-app-files.test.ts` covers a
    missing starter, so deleting `:340-349` keeps all 46 tests green. That
    breaks the Definition of done ("every added behaviour has a test that fails
    without the change"). The message text and the `techStack` metadata are also
    unpinned by the spec.
  - **Fix:** add TP30: inject `buildFullAppFiles` returning
    `{ starterFileCount: 0, … }` for `reactjs` and assert one warn `stage_log`
    with stage `starter.merge.starter_missing`. Also assert none for
    `react-native`. Record the message text in the spec.
  - → fixed in
    `apps/code-generation-worker/src/features/code-generation/create-job-processor.review.test.ts:180`
    and `:201` (test:
    `apps/code-generation-worker/src/features/code-generation/create-job-processor.review.test.ts::review 06 F4: a missing starter is announced > a reactjs job whose starter is missing publishes one warn starter_missing stage_log`,
    `…> a react-native job with no starter files publishes no starter_missing stage_log`).
    Test-only; red proven by disabling the `create-job-processor.ts:343` block.
    Message text not recorded in the spec (fixer may not edit the spec).

- **F5 · minor · layers/logging**
  `apps/code-generation-worker/src/features/code-generation/create-job-processor.ts:164`,
  `:390`, `:508-509`
  - **Intent:** spec § Contracts says log fields are "`jobId`, `projectId`,
    `turnId`, `codeGenerationId`, `workerName` and counts only", with a fixed
    list of stages.
  - **Failure:** `transcript.save_failed` and `preview_enqueue_failed` add a
    free-text `error` (`:390`, `:509`, e.g. an S3 or Redis message that may
    carry keys or hosts). `preview_enqueue_failed` adds `revisionId`. A new
    stage `codegen.create.row_not_moved_to_running` (`:164`) is not in the list.
  - **Fix:** either drop the extra fields and stage, or (more useful) amend the
    spec's log list to allow a truncated `error` and `revisionId` and name the
    debug stage.
  - → not fixed: minor, outside the fix scope set by the lead (F1, F2, F4 only).

- **F6 · minor · clarity**
  `apps/code-generation-worker/src/features/code-generation/create-job-processor.ts:340`
  - **Intent:** decide once whether the stack has a preview.
  - **Failure:** `hasPreviewTemplate` is computed at `:182`, returned, and
    threaded into `generateAndCommitFullApp` (`:202`, `:241`).
    `publishStarterMergeWarnings` then recomputes it with
    `getCodegenPreviewTemplate(payload.techStack)`. That gives two sources for
    the same fact in one job.
  - **Fix:** pass `hasPreviewTemplate` through `commitFullAppAsFirstRevision`
    into `publishStarterMergeWarnings`.
  - → not fixed: minor, outside the fix scope set by the lead (F1, F2, F4 only).

- **F7 · minor · process**
  `docs/features/001-architecture-revamp/decisions.md:248` (and
  `apps/code-generation-worker/src/features/code-generation/create-job-repository.ts:34`)
  - **Intent:** execute-stage deviations go in decisions.md § "Spec 06 ·
    execute".
  - **Failure:** there is no such section; only "Spec 06 · TDD" exists. These
    deviations from the spec are unrecorded:
    - `PostgresCreateJobRepository` takes `injectedDatabase?` with a lazy
      `import('@repo/database')` (`:34-38`) instead of the contract's
      `constructor(database = db)`.
    - The `starter_missing` warning text is chosen by the implementation
      (`create-job-processor.ts:345`).
    - The extra log stage and fields from F5.
  - **Fix:** add the "Spec 06 · execute" section that lists them, and update the
    spec Contracts constructor line.
  - → not fixed: minor, outside the fix scope set by the lead (F1, F2, F4 only).

## Checked and fine

- **Spec coverage:** R1–R15 are all built. Each TP01–TP29 row maps to an
  asserting test (TP23 ran against Postgres). No out-of-scope work: legacy files
  are untouched, and there is no sandbox work or incremental sync.
- **Correctness (other):** the warm and apply job payloads and dedupe match
  Contracts, and apply is skipped without a template (TP12, TDD note). The error
  mapping is a plain `if` chain matching the table. Transcript-save and enqueue
  failures are non-fatal. `fallbackModel ?? null`, `extendLease` after the
  stream, metadata published once, and `actionsCount = files + shellCommands`
  are all correct. The prompts are verbatim copies of `prompts.ts:12-41` plus
  the CDATA sentence. Starter merge steps 1–5 match the algorithm and the legacy
  rules (`sandbox-preview-runner.ts:164-200`), and invalid generated JSON is
  kept (TP25).
- **Layers:** worker shape is processor → stage helpers (`starter-app-files`,
  `create-prompts`) → `create-job-repository` → `create-job-events`, with
  production wiring split out. Env comes only through `serviceConfiguration`.
  Prompts are named constants beside the stage.
- **Security and tenancy:** no new HTTP entry point. The worker trusts the
  `parseCodegenJobPayload`-validated envelope. No secrets in code. Unsafe
  generated paths are dropped before commit.
- **Data:** no migration. Every status write is a single conditional UPDATE on
  the PK (`id` + status `IN`). No code columns are written (TP23). No queries in
  loops.
- **Tests:** names describe scenarios, error paths are covered (TP13–TP18,
  TP21–TP28), and assertions are on state and events, not mock calls. No skipped
  or focused tests. The fixtures are in `__fixtures__/`.
- **Blast radius:** `processCreateJob` keeps the stub's signature (router
  `codegen-job-router.ts:13`). `startCodegenJobConsumer`'s new parameter is
  optional (`index.ts:30` unchanged). `stopCodegenJobConsumer` still resolves
  with no consumer (`entry-point-stubs.test.ts` green). `starter-files.ts` gets
  only a comment, and all exports are kept.
- **Repo checks:** `repo-checks.sh` prints `OK`.

Not findings (already open questions in the spec, no deviation in code): Q3
retry after first commit, Q4 unclosed artifact, Q5 `src/` paths and
`InvalidRevisionFilePathError` retry loop, Q6 blank title
(`artifact.title === ''` behaves the same way), Q7 legacy
`codegen:workers`/`codegen:restore` lists losing their only consumer, and Q8
unhandled boot rejection, which matters now because on this base
`RedisStreamJobConsumer.start()` is still the spec 01 stub.

## Lead verification

- **F1 · confirmed (success path), confirmed-lower-impact (failure path, dead
  letter).** Read `create-job-processor.ts:111-147, 396-418`.
  `markTurnAsRunningIfStillQueued` returning `already_finished` is the only
  replay gate, so a throw between `markTurnAsCompleted` and
  `markCodeGenerationAsCompleted` strands a successful generation: row
  `running`, no completion events, no apply `preview.ensure`. Fix scope for the
  fixer: processor success and failure paths write the `code_generation` row
  before the turn (row updates are conditional on `queued|assigned|running`, so
  re-running is harmless). The dead-letter handler keeps its turn-first guard
  (TP24 depends on it); a throw there leaves the row `running` until the spec 16
  reaper fails it, which is the correct final status, so it is not changed here.
  Residual: a process crash after the turn write but before publish/enqueue
  still loses events — recorded in decisions.md as accepted until a
  replay-finish step exists.
- **F2 · confirmed.** `failCreateTurnWithReason` (`:444-477`) ignores the
  boolean from `markTurnAsFailed`; the dead-letter handler guards the same case
  (`codegen-job-consumer.ts:88-94`). A late failing attempt publishes
  `turn_failed`/`error` after `completed`.
- **F3 · downgraded to minor — deferred to spec amendment.** The behaviour is
  exactly what spec 06's algorithm line and frozen TP21 require, so the fixer
  cannot change it. Exposure is limited: dead letter only follows exhausted
  retries and the message reaches only the job owner's authenticated stream.
  Logged as open question Q10 on spec 06 (store/publish a fixed sentence, log
  the raw error).
- **F4 · confirmed.** No test covers `starter.merge.starter_missing`
  (`:340-349`); grep of both test files finds no `starter_missing`.
- F5–F7 minors stay as written.

## Result

Findings:

- Blocker: F1 confirmed, fixed (row written before turn on success and failure;
  red-then-green tests in `create-job-processor.review.test.ts`). Dead-letter
  order unchanged by decision; crash-after-turn residual accepted in
  decisions.md § Spec 06 · review.
- Major: F2 confirmed, fixed (no `turn_failed`/`error` when turn no longer
  running; 2 red-then-green tests). F4 confirmed, fixed (2 tests;
  mutation-checked). F3 downgraded to minor, deferred to spec 06 Q10
  (spec-mandated, frozen TP21).
- Minor: F3, F5, F6, F7 open.

Verify (worktree 06, after fixes):

- `bunx turbo run lint --filter='!mobile'` → pass (Bun services have no lint
  script; codeGeneration not covered)
- `bun run format:check` → fail (45 files, same pre-existing set as execute; no
  `apps/code-generation-worker/src/features/code-generation/` file flagged)
- `bunx turbo run check-types --filter='!mobile'` → pass
- `bun test` → fail (202 pass, 2 fail: `migrations against Postgres > TP05` and
  `revisions package dependencies > TP19` timed out at 5000ms under load average
  ~55; reruns time out other dependency/migration tests, e.g. codeGeneration
  TP20, which timed out at base 347f6ea too. No spec 06 test failed.)
- `bun test apps/code-generation-worker` → 92 pass, 1 fail (TP20
  dependency-resolution timeout, load-related; passed in fixer's reruns)
- `bunx turbo run build --filter='!mobile'` → pass
- `repo-checks.sh <wt> 347f6ea` → OK
- `guard-paths.sh frozen` → OK
- Mobile checks → not run (no mobile change); `bunx knip` → not run
  (report-only)

Follow-ups: rerun `bun test` on an idle machine before merge; amend spec 06 §
Decisions "Ordering"/`failTurn` algorithm text to match decisions.md (spec 06
review entry); resolve Q10.

Ready: yes
