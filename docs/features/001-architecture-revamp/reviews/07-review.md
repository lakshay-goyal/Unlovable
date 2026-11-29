# Review 07 — Edit and repair worker (T07)

Base 347f6ea · files 37 (2 modified, 35 untracked) · tier deep

Commands run in the worktree:

- `bun test apps/code-generation-worker/src/features/edits` — pass (57 pass, 0
  fail, 10 files).
- `bunx turbo run check-types --filter=code-generation-worker` — pass.
- `bash .claude/scripts/repo-checks.sh <wt> 347f6ea` — `OK`.
- Full CI chain — not run (the reviewer scope is spec 07; lint does not cover
  Bun services anyway).

## Findings

- **F1 · blocker · correctness**
  `apps/code-generation-worker/src/features/edits/edit-job-processor.ts:66-73`
  (same shape in `repair-job-processor.ts:65-70`). Intent: when a job is
  delivered again after a crash that happened after the commit (E13, Q4), skip
  the HEAD check and rely on `commitRevision`'s per-turn idempotency to return
  the first revision. Failure: on `already_running` the processor does the whole
  turn again, including a new main model call (`editAndCommit` →
  `streamEditReplyFromModel`). Only `commitRevision` is idempotent. Spec 03 R2
  returns the existing revision only when the new reply gets that far. Concrete
  case: turn T committed `rev_2`, HEAD = `rev_2`, then the worker crashed before
  `markTurnAsCompleted`. On redelivery the model times out, returns no `<edit>`,
  or the new edits fail to apply. Each of these ends in `failTurnWithReason`
  (`llm_timeout` / `no_changes` / `edit_apply_failed`). The turn row is now
  `failed` with `resultRevisionId = null` while the project's HEAD is the
  revision this turn committed. The user sees a failure for a change that is
  live. Even when the second reply succeeds, the turn and transcript are wrong.
  `edit_applied` events, `assistantSummary` and the transcript's
  `rawModelOutput`/`editOutcomes` describe the second reply. The committed
  files, title and `changedPaths` come from the first. Every redelivery also
  pays for a full model call. TP20/TP30 pass only because the fake model replays
  the same successful reply. Fix: before any model call on `already_running`,
  look up the revision this turn already committed. Add `findRevisionByTurnId`
  to `TurnRepository` (or to the `RevisionStore` per spec Q4), or read the HEAD
  revision's `turn_id`. If one exists, go straight to
  transcript/complete/publish/enqueue with that revision and its stored title as
  the summary. Only when none exists, run the HEAD check and the normal path.
  Add a test where the redelivered model reply is a timeout (or no-edit) and the
  turn must still complete with `rev_2`. → fixed in
  apps/code-generation-worker/src/features/edits/edit-turn-commit-steps.ts:282
  (`findRevisionAlreadyCommittedByTurn`) and :312
  (`finishTurnFromItsEarlierCommitIfAny`), wired at
  apps/code-generation-worker/src/features/edits/edit-job-processor.ts:75 and
  apps/code-generation-worker/src/features/edits/repair-job-processor.ts:73
  (test:
  apps/code-generation-worker/src/features/edits/edit-job-processor-review.test.ts::a
  re-delivered turn that already committed completes with its revision even when
  the model would now time out; also ::…even when the new reply would hold no
  edit, ::a re-delivered turn that never committed while HEAD moved fails with
  conflict and makes no model call, ::a re-delivered turn that never committed
  runs the normal edit path;
  apps/code-generation-worker/src/features/edits/repair-job-processor-review.test.ts::a
  re-delivered repair that already committed completes with its revision without
  a model call). Lookup via existing `commitRevision` idempotency (spec 03 R2),
  no interface change; see decisions.md § Spec 07 · review.

- **F2 · blocker · correctness**
  `apps/code-generation-worker/src/features/edits/edit-apply-pipeline.ts:112-133`
  (with `:75-83`, `edit-turn-commit-steps.ts:121-131`,
  `__test-helpers__/exact-match-edit-applier.ts:73-101`). Intent: one
  `FileApplyResult` per path. A path's failed edit is rebuilt by merging every
  patch block for that path, and fallbacks run once per failed file. Failure:
  the real `applyFileEditsToFiles` returns one outcome **per edit, in edit
  order** (spec 04 Changes 9 step 3/5, R5 "leave that whole file as it was
  before _the edit_"). The test helper instead returns one outcome per path and
  rolls back all edits of a path together, so the pipeline was built and tested
  against a contract production does not have. With spec 04 there are three
  failures: (a) Two `<edit>` blocks for `src/App.tsx` that both apply give two
  `applied` outcomes. `recordApplied` runs twice and `publishEditAppliedEvents`
  emits two `edit_applied` for the same path. This breaks R11 and is exactly the
  TP35 scenario, which passes only with the helper. (b) The first edit applies
  and the second fails. The result is `applied exact` plus a fallback result for
  the same path, so `edit_applied` is again emitted twice. The self-correct
  prompt shows the merged blocks, including the first block whose SEARCH text
  has already been replaced in `currentContent`. That pushes the model to copy a
  SEARCH that no longer exists, so the result is `search_not_found` and then a
  rewrite call. (c) Two failing edits for one path give two failed outcomes.
  `filesNeedingModel` counts the path twice toward
  `MAXIMUM_FILES_WITH_FALLBACK_CALLS`, and the loop runs two
  self-correct+rewrite ladders: up to 4 model calls for one file, against the
  "at most two extra model calls per failed file" decision. A mixed
  `[create X, patch X]` also breaks. `findFailedEditForPath` returns the last
  edit (the patch), so `file_already_exists` on the create is reported as failed
  instead of taking the free rewrite path. Fix: collapse outcomes to one per
  path before Step 2: a path is failed if any of its edits failed (keep the
  first failure's reason), otherwise applied with the weakest strategy. For a
  failed path, restore its content to the base content in `workingFiles`, so
  self-correct and rewrite see one consistent file, and run the ladder once.
  Make `exact-match-edit-applier.ts` return per-edit outcomes in edit order like
  spec 04. Then TP35 (both sides) checks the production contract. → fixed in
  apps/code-generation-worker/src/features/edits/edit-apply-pipeline.ts:92
  (`collapseOutcomesByPath`), :123 (`restorePathToBaseContent`), :160, :298
  (`retryEditsForPath` all-edits-applied), :346 (create→rewrite with the path's
  other edits) (test:
  apps/code-generation-worker/src/features/edits/edit-apply-pipeline-review.test.ts::two
  edits for one path that both apply give a single applied result for that path;
  ::a path whose second edit fails is reset to its base content before
  self-correct and reported once; ::two failing edits for one path run the
  fallback ladder once: at most two extra calls; ::the fallback cap counts
  failed paths, not failed edits; ::a create of an existing file followed by a
  patch of it takes the free rewrite path;
  apps/code-generation-worker/src/features/edits/edit-job-processor-review.test.ts::two
  edit blocks for one path both apply and produce a single edit_applied with the
  per-edit engine). New helper
  apps/code-generation-worker/src/features/edits/**test-helpers**/per-edit-exact-match-edit-applier.ts;
  the frozen `exact-match-edit-applier.ts` is unchanged.

- **F3 · major · spec coverage**
  `apps/code-generation-worker/src/features/edits/repair-job-processor.ts:82-87`.
  Intent: R14 / § Repair differences —
  `focusPaths = extractKnownFilePathsFromErrorText({ errorText, … })`. Failure:
  focus paths are taken from `errorTextTail` (the last 6 000 characters), not
  from `errorText`. Next.js build output names the failing file first
  (`./app/page.tsx:12:5` …) and then prints a long import trace or stack. When
  the whole text is over 6 000 characters the file name is in the cut-off head,
  so `focusPaths` is `[]`. The named file is then not put first in the context,
  which breaks R14, and the context falls back to keyword scoring of stack-trace
  words. No test uses an error longer than the cap. Fix: pass
  `payload.errorText` to `extractKnownFilePathsFromErrorText`. Keep the tail
  only for the prompt (which `buildRepairUserMessage` already slices) and, if
  wanted, for scoring. Add a TP28 variant with the path in the first line and
  more than 6 000 characters after it. → fixed in
  apps/code-generation-worker/src/features/edits/repair-job-processor.ts:93
  (test:
  apps/code-generation-worker/src/features/edits/repair-job-processor-review.test.ts::a
  repair puts the file named in the first line first even when the error is
  longer than the prompt cap)

- **F4 · major · tests**
  `apps/code-generation-worker/src/features/edits/edit-turn-commit-steps.ts:76-84`,
  `edit-apply-pipeline.ts:156-160`, `:260-264`. Intent: the Events table
  requires `stage_log` events `edits.fallback.self_correct` /
  `edits.fallback.file_rewrite` ("Retrying the edit for <path>.") and
  `edits.delete.already_missing`. Execute added a `publishStageLog` callback to
  carry them. Failure: no test asserts any of these events (grep for
  `edits.fallback` / `already_missing` in the test files finds nothing).
  Deleting the `publishStageLog` wiring at `edit-turn-commit-steps.ts:76-84`, or
  misspelling a stage, keeps every test green. Definition of done requires a
  failing test for every added behaviour. Fix: in `edit-job-processor.test.ts`,
  extend TP36 (or TP23) to assert the `stage_log` events for the self-correct
  and rewrite calls, with stage, level `info` and message. Add a
  delete-of-missing-file case asserting `edits.delete.already_missing`. → fixed
  in
  apps/code-generation-worker/src/features/edits/edit-job-processor-review.test.ts:185
  and :214 (test:
  apps/code-generation-worker/src/features/edits/edit-job-processor-review.test.ts::the
  self-correct and file-rewrite fallbacks each publish an info stage_log naming
  the file; ::deleting a file that is already missing publishes an info
  stage_log and the turn still completes). Mutation check: removing the
  `publishStageLog` wiring in edit-turn-commit-steps.ts makes both fail.

- **F5 · minor · errors/logging**
  `apps/code-generation-worker/src/features/edits/context/edit-context-builder.ts:57`,
  `edit-turn-commit-steps.ts:169`, `:199`. Intent: spec § Log stages says
  "Fields: ids and counts only". Failure: `provider_failed`,
  `transcript.save_failed` and `preview_enqueue_failed` log raw `error.message`.
  A future MCP or web-crawl provider error, or an S3/Redis client error, can
  carry URLs with credentials or request bodies into the logs. Fix: log
  `errorName` (`error.name`) or a classified code, or amend the spec to allow a
  bounded message and note it in decisions.md. → fixed in
  apps/code-generation-worker/src/features/edits/context/edit-context-builder.ts:57,
  apps/code-generation-worker/src/features/edits/edit-turn-commit-steps.ts:174,
  :204 (log `errorName`) (test:
  apps/code-generation-worker/src/features/edits/edit-log-fields-review.test.ts::provider,
  transcript and preview-enqueue failures log the error name and never its
  message; child-process helper
  apps/code-generation-worker/src/features/edits/**test-helpers**/run-edit-job-with-leaky-errors.ts)

- **F6 · minor · spec coverage**
  `apps/code-generation-worker/src/features/edits/edit-apply-pipeline.ts:41-43`,
  `:277`, `:53`; new files `edit-turn-commit-steps.ts`,
  `edit-turn-dependencies.ts`. Intent: the `EditApplyPipelineDependencies` /
  `applyEditsWithFallbacks` contracts and Changes item 10 (shared helpers in
  `edit-turn-shared-steps.ts`). Failure: the build adds an optional
  `temperature` (default `0`, not `codegenTemperature` as the LLM-requests
  section says) and an optional `publishStageLog`. It also moves
  `commitRevisionAndAnnounce`, `enqueuePreviewForNewRevisionSafely` and the
  commit steps into two files the spec does not list. decisions.md has no "Spec
  07 · Execute" entry recording these interpretations. Every pipeline test
  builds the pipeline without `temperature`, so fallback calls in tests use `0`,
  and no test checks that fallback requests carry `codegenTemperature`. Fix:
  make `temperature` required (production already passes it) and drop
  `DEFAULT_FALLBACK_CALL_TEMPERATURE`. Then record the contract additions and
  the file split in decisions.md § Spec 07. → not fixed: `temperature` cannot
  become required because the frozen `edit-test-setup.ts` /
  `edit-apply-pipeline.test.ts` build the pipeline without it. The optional
  `temperature`, `publishStageLog` and the file split are now recorded in
  decisions.md § Spec 07 · review.

- **F7 · minor · correctness**
  `apps/code-generation-worker/src/features/edits/context/repository-files-context-provider.ts:53`.
  Intent: the file budget is `maxCharacters - repositoryMapLength`. Failure: in
  a large project where the repository map alone is longer than
  `editContextMaxCharacters`, `budgetForFiles` goes negative. No file is
  included, and the entry-file fallback (`:40-42`) cannot help because it also
  goes through the budget check. The model gets zero editable files and can only
  use `rewrite`. In addition, `EditContext.usedCharacters`
  (`edit-context-builder.ts:66-72`) leaves out the map, so the
  `codegen.edit.context.built` log under-reports what the provider budgeted.
  Fix: clamp the budget at 0, then log or `stage_log` a warning when the map
  alone uses up the budget. Decide (and document) whether `usedCharacters`
  includes the map. → not fixed: minor, left as written per lead instruction;
  noted in decisions.md § Spec 07 · review.

## Checked and fine

- Layers — processors are short recipes over shared step modules. Context
  collection goes only through `ContextSourceProvider` (R4). Prompts are named
  constants beside the stage. No queue or channel names are inlined:
  `PREVIEW_JOBS_STREAM` and `PREVIEW_ENSURE_DEDUPLICATE_SECONDS` come from
  `@repo/service-integrations/constants`.
- Security and tenancy — no new HTTP entry points. Revision reads and commits
  are scoped by `projectId` from the validated job payload. Prompts and
  generated code are not logged.
- Data — no schema or migration changes. The history query is bounded
  (`limit + 1`, newest first), and there are no queries inside per-file loops.
- Blast radius — `codegen-job-router.ts` still imports `processEditJob` /
  `processRepairJob` with unchanged signatures.
  `check-types --filter=code-generation-worker` passes.
- Repo checks — `repo-checks.sh` prints `OK` (tracked diff and untracked files).

## Lead verification

- **F1 · confirmed.** `edit-job-processor.ts:66-73` /
  `repair-job-processor.ts:65-70`: on `already_running` the processor calls
  `editAndCommit` → `streamEditReplyFromModel` before any check for an existing
  revision of this turn. `RevisionStore`
  (`packages/project-revisions/src/revision-types.ts:78-90`) has no turn lookup,
  so idempotency lives only in `commitRevision`. A second-call
  timeout/no-edit/apply failure reaches `failTurnWithReason` while HEAD is this
  turn's revision. Spec E13 only describes the success path; the failure path is
  a spec gap, fix stays inside spec 07's owned paths where possible.
- **F2 · confirmed.** Spec 04 engine
  (`../001-architecture-revamp-04/packages/project-revisions/src/search-replace/apply-file-edits.ts:99-119`,
  spec 04 step 5 "outcomes in edit order") pushes one outcome per edit, not per
  path. `edit-apply-pipeline.ts:107-127` iterates outcomes as if one per path;
  the exact-match test helper hides it.
- **F3 · confirmed.** Spec 07 § repair differences:
  `focusPaths = extractKnownFilePathsFromErrorText({ errorText, … })` — full
  text. `repair-job-processor.ts:82-87` passes `errorTextTail`. Only the
  prompt's `## Error output` is capped at 6 000.
- **F4 · confirmed.** Definition of done requires a failing test for every added
  behaviour; deleting the `edits.fallback.*` / `edits.delete.already_missing`
  log wiring leaves the suite green.

## Result

Findings: 2 blockers (F1, F2) fixed · 2 majors (F3, F4) fixed · 3 minors: F5
fixed, F6 recorded in decisions.md § Spec 07 · review (no code change; frozen
tests construct without `temperature`), F7 open.

Lead notes on fixer hunks:

- F1 probe calls `commitRevision(base files on base revision)`. Against spec 03
  step order (turn lookup step 2 → `EmptyRevisionError` step 4 → blobs step 6)
  it never writes. Residual minor: a base revision with zero files would fail R1
  validation (not Empty/Conflict) and be rethrown to queue retry. Recovered turn
  has default summary, no transcript, no `edit_applied` (first reply lost) —
  documented.
- F2 collapse groups by `outcome.path`; spec 04 reports `invalid_path` with the
  raw path while others are normalized, so `./a.ts` + `a.ts` could split into
  two groups. Minor, not opened.

Verify (inside worktree, after fixes):

- `bunx turbo run lint --filter='!mobile'` → pass (Bun services have no lint
  script; codeGeneration not covered)
- `bun run format:check` → fail (46 warnings, all pre-existing: `.claude/**`,
  other specs' tests and docs; none under `features/edits/` or
  `docs/learn/07-*`)
- `bunx turbo run check-types --filter='!mobile'` → pass
- `bun test` → pass (224 pass, 0 fail)
- `bunx turbo run build --filter='!mobile'` → pass
- Mobile checks → not run (no mobile change)
- `repo-checks.sh <wt> 347f6ea` → OK
- `guard-paths.sh frozen <wt> tests/07-tests.sha` → OK

Ready: yes
