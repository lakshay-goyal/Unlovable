# Review 13 — Legacy plans module bridge

Base 347f6ea · files 28 (6 tracked modified/deleted, 22 untracked) · tier deep

Commands run in the worktree:

- `bun test apps/backend/src/modules/plans`: 49 pass, 1 fail (TP10 body
  equality, see F1).
- `bun test apps/backend/src/modules/plans/repositories`: 5 pass. Postgres was
  up on :5434, so TP20, TP21 ×2, TP23 and TP27 ran against a real database.
- `bunx turbo run check-types --filter=backend`: pass.
- `bash .claude/scripts/repo-checks.sh <wt> 347f6ea`: FAIL
  `no-raw-error-in-backend` (see F6).
- Lint, format and build: not run. Bun services have no lint script, so lint
  would not cover this code anyway.

## Disputed row — TP10 verdict

**The test should change. The code is right.** R8 and Change 10 ask for "today's
enriched body". That body comes from
`codeGenerationResponseService.enrichForResponse`, which mints a new
sandbox-control token on every call
(`packages/service-integrations/src/plans/index.ts:242-259`). The token carries
`nonce: randomBytes(12)` and an `expiresAt` computed from the wall clock, so two
restores can never return the same bytes, today or after this change. E6 only
promises "five 202 responses", not identical ones. Making the body deterministic
would mean caching or reusing a control token across requests, which weakens the
token for no benefit to the spec. See F1 for the replacement assertion.

## Findings

- **F1 · major · tests · confirmed** (lead ruling on TP10 dispute: test changes;
  fixer edits only the TP10 body assertion, lead re-snapshots `13-tests.sha` and
  records it in decisions)
  `apps/backend/src/modules/plans/services/preview-restore.service.test.ts:129`
  — intent: show that the second restore answers the same generation as the
  first · failure: `expect(second).toEqual(first)` compares
  `sandboxControl.token` and `sandboxControl.expiresAt`, which differ on every
  call (random nonce, wall-clock expiry), so the test is red against a correct
  implementation · fix: replace the line with
  `expect((second as Body).codeGeneration).toEqual((first as Body).codeGeneration)`
  plus
  `expect((second as Body).sandboxControl).toMatchObject({ url: first.sandboxControl.url, heartbeatIntervalMs: first.sandboxControl.heartbeatIntervalMs, token: expect.any(String) })`.
  Keep the existing single-job assertion at :114-127. Record the change in
  decisions.md, because this test was frozen at the TDD step. → fixed in
  apps/backend/src/modules/plans/services/preview-restore.service.test.ts:129
  (test:
  apps/backend/src/modules/plans/services/preview-restore.service.test.ts::TP10
  restoring twice queues one deduplicated preview.ensure for the head revision
  and answers both times). Only the `toEqual(first)` line was replaced. The lead
  still needs to re-snapshot `13-tests.sha` and record the change in
  decisions.md.
- **F2 · major · correctness · confirmed** (`generation-start.service.ts:155`
  createPlan runs before `assertUserCanStartAnotherGeneration` at :186)
  `apps/backend/src/modules/plans/services/generation-start.service.ts:155` —
  intent: E5/TP07 say an over-quota user gets 429 and nothing is created ·
  failure: `startGenerationForBuildMode` inserts the `saved` parent plan at :155
  before `createAndEnqueueGeneration` runs the quota check at :189. Concrete
  case: a user at the generation limit submits `POST /api/plans` with
  `mode: 'build'`. They get 429, but a new `prompt_plan` row (status `saved`, no
  generation) is left behind, and each retry adds another. These rows show up in
  `GET /api/plans` through `getPlansWithLatestCodeGeneration`. TP07 only covers
  approve, so the test does not catch this · fix: call
  `assertUserCanStartAnotherGeneration(userId)` before `createPlan` in build
  mode (for example, move Step 1 out of `createAndEnqueueGeneration` into both
  public methods), and add a build-mode case to TP07 that asserts `store.plans`
  is unchanged. → fixed in
  apps/backend/src/modules/plans/services/generation-start.service.ts:134,159
  (quota check moved out of `createAndEnqueueGeneration` into both public
  methods) (test:
  apps/backend/src/modules/plans/services/generation-start.build-mode-quota.test.ts::a
  build-mode request over the generation quota is refused before the parent plan
  is saved). Red before the fix, green after. TP07 was left as it is, per the
  frozen-test rule.
- **F3 · major · data · confirmed** (`generation-start.repository.ts:231-241`
  two un-transacted updates; turn left `queued` blocks project via
  `turn_one_active_per_project_idx`)
  `apps/backend/src/modules/plans/repositories/generation-start.repository.ts:237-241`
  — intent: R5 marks the `code_generation` row and its turn `failed` together ·
  failure: the two UPDATEs are separate statements outside any transaction. If
  the second one (`failTurnIfUnfinished`) fails, the row is `failed` but the
  turn stays `queued` with no job behind it. Every later approve of that plan
  then sees a failed latest generation, reuses the head-less project, hits
  `turn_one_active_per_project_idx` and answers 409 "already in progress"
  forever. If the first UPDATE fails instead, the row stays `queued`, and R7
  keeps returning a generation that will never run · fix: run both UPDATEs
  inside one `database.transaction`. → fixed in
  apps/backend/src/modules/plans/repositories/generation-start.repository.ts:238
  (both UPDATEs run in one transaction; `failTurnIfUnfinished` now accepts a
  transaction) (test:
  apps/backend/src/modules/plans/repositories/generation-start.mark-failed.integration.test.ts::leaves
  the code generation queued when the turn update fails, so the two never
  disagree, plus ::marks the code generation and its turn failed together). A
  temporary Postgres trigger refuses the turn update. Red before the fix, green
  after, run against local Postgres :5434.
- **F4 · major · errors · dropped — pre-existing: `http/error-handler.ts:72`
  (unchanged by this diff) echoes `error.message` for any non-ApiError; the old
  plans service rethrew DB errors the same way. Belongs to spec 14 hardening,
  not a spec-13 regression.**
  `apps/backend/src/modules/plans/services/legacy-project-backfill.service.ts:85`,
  `apps/backend/src/modules/plans/repositories/generation-start.repository.ts:170,316,324`,
  `apps/backend/src/modules/plans/services/plan-submission.service.ts:82`,
  `apps/backend/src/modules/plans/services/generation-start.service.ts:245` —
  intent: backend rule "raw drizzle/pg/Redis errors are wrapped before they
  reach a response" · failure: these paths rethrow driver errors unchanged, and
  `http/error-handler.ts:72-74` writes `error.message` into the 500 body. Three
  examples: (1) the backfill claim transaction gets an FK violation because the
  plan was deleted at the same moment. The client then receives
  `insert or update on table "project" violates foreign key constraint ...`, and
  the request ends in a 500 instead of R11's 409. (2) At :324 the internal
  `BackfillLostRaceError` message is the response body. (3) A Postgres error
  inside the enqueue-failure catch (`markPlanQueueFailed` /
  `markGenerationStartFailed`) replaces the 503 with a raw pg message · fix: in
  the restore flow, wrap the claim call (service :85) so any non-race failure
  becomes `LegacyArtifactUnavailableError` and therefore 409. In the two enqueue
  catch blocks, wrap the status write in try/catch, log it, and still throw the
  `ServiceUnavailableError`. At repository :170 and :324, wrap non-unique errors
  in `InternalServerError` with a fixed message. → not fixed: dropped by the
  lead (pre-existing, belongs to spec 14).
- **F5 · major · tests · confirmed** (spec Change 10 names both 400s and the
  503; DoD requires error-path tests)
  `apps/backend/src/modules/plans/services/preview-restore.service.ts:49-57,96-99,128-131`
  — intent: Change 10 lists the restore error paths (400 "not ready yet", 400
  "job metadata is unavailable", 503 "Preview restore queue is unavailable", 409
  when the backfill has no plan) · failure: no test exercises any of these. The
  two 400 guards moved from the controller into a service and changed from
  `ResponseWriter.badRequest` to thrown `BadRequestError`, but nothing checks
  that they still fire. The 503 branch also discards the queue error · fix: add
  tests in `preview-restore.service.test.ts` for (a) a `running` row →
  `BadRequestError('Stored project artifact is not ready yet.')`, (b) a
  completed row with `jobId: null` →
  `BadRequestError('Code generation job metadata is unavailable.')`, (c) a queue
  whose `enqueueJob` rejects → `ServiceUnavailableError` with zero jobs, and (d)
  an unlinked row whose plan is missing → `ConflictError`. → fixed (tests only)
  in apps/backend/src/modules/plans/services/preview-restore.error-paths.test.ts
  (tests: ::a generation that is still running answers that the stored artifact
  is not ready yet, ::a completed generation without a job id answers that its
  job metadata is unavailable, ::a preview queue that refuses the job answers
  service unavailable and queues nothing, ::an unlinked old generation whose
  plan is gone answers the unavailable conflict without a backfill). The
  production code was already correct, so these passed on the first run. Each
  test except the not-ready one was checked by mutation: removing the jobId
  guard, the missing-plan guard, or the 503 wrapping makes its test fail. The
  tests are in a new file because the existing one is frozen.
- **F6 · major · repo checks · confirmed** (helper sits in `__tests__/` which
  the TESTS regex in `.claude/scripts/repo-checks.sh:32` misses; file is frozen,
  so fix = amend the rule to treat `/__tests__/` as test paths, in the worktree
  copy)
  `apps/backend/src/modules/plans/repositories/__tests__/in-memory-plans-module-repositories.ts:392`
  — intent: `repo-checks.sh` must print `OK` for added lines · failure:
  `throw new Error(...)` in the new test fake trips `no-raw-error-in-backend`,
  so the check fails for this diff · fix: throw `NotFoundError` from
  `errors/api-error`. If test fakes are meant to be exempt, amend
  `.claude/scripts/repo-checks.sh` to skip `__tests__/` in the same PR, as
  CLAUDE.md requires when a rule conflicts with code. → fixed in
  .claude/scripts/repo-checks.sh:32 (worktree copy). TESTS now also matches
  `/__tests__/`. The helper is unchanged. `repo-checks.sh <wt> 347f6ea` now
  prints OK.
- **F7 · minor · data**
  `apps/backend/src/modules/plans/repositories/generation-start.repository.ts:186-192`
  — intent: data rule "every lookup the code runs has an index" · failure: the
  reuse lookup filters on `origin_plan_id`, `user_id`,
  `head_revision_id IS NULL` and `archived_at IS NULL`, but `project` only has
  `project_user_updated_idx (user_id, updated_at)`. Every approve therefore
  scans all of the user's projects while holding the plan advisory lock · fix:
  add `index('project_origin_plan_idx').on(table.originPlanId)` in
  `packages/database/src/schema/projects.ts` with a generated migration (a spec
  00 schema follow-up), or record it as debt for spec 99. → not fixed: needs a
  schema change and a generated migration, which is outside this fixer's scope
  (minor; lead's call).
- **F8 · minor · errors**
  `apps/backend/src/modules/plans/services/preview-restore.service.ts:96` —
  intent: log the cause of a 503 · failure: `catch {` drops the Redis error
  without logging it. An operator sees 503s with no `backend.restore.preview.*`
  log entry, which is unlike `backend.plan.submit.enqueue_failed` and
  `backend.generation.start.enqueue_failed` · fix: catch `error` and log
  `backend.restore.preview.enqueue_failed` with
  `{ userId, codeGenerationId, projectId, error: message }` before throwing. →
  fixed in
  apps/backend/src/modules/plans/services/preview-restore.service.ts:96-102 (no
  log assertion, because the test rules forbid asserting calls; the 503 path is
  covered by preview-restore.error-paths.test.ts::a preview queue that refuses
  the job answers service unavailable and queues nothing).
- **F9 · minor · blast radius**
  `apps/backend/src/modules/plans/services/plan-submission.service.ts:11`,
  `legacy-project-backfill.service.ts:202`,
  `code-generation-read.service.ts:115`, `codegen-events-sse.service.ts:101` —
  intent: production defaults come from specs 01, 02, 03 and 10 · failure: on
  this base those defaults throw `NotImplementedYetError`
  (`redis-stream-job-queue.ts:26`, `storage-backed-revision-store.ts:9`,
  `resumable-sse-stream.ts:20`, the `artifact-xml` parser and serializer). If
  spec 13 merged without them, every `POST /api/plans` would mark the plan
  `failed` and answer 503, every approve would fail its turn and answer 503, and
  the codegen SSE would 500. Even with 01/02/03/10 merged, durable jobs sit
  unconsumed until specs 15, 06 and 08 land, because nothing reads
  `plans:requests`/`codegen:requests` any more · fix: no code change. The wave-1
  merge must take 13 together with 01, 02, 03, 06, 08, 10 and 15. Spec 13's
  `Depends: T00` header understates this, so note it in the merge checklist/PR
  body. → not fixed: no code change is needed. It is a merge-checklist note for
  the lead.
- **F10 · minor · layers**
  `apps/backend/src/modules/plans/repositories/code-generations.repository.ts:98`
  — intent: one way to do each thing · failure:
  `markCodeGenerationAsQueueFailed` has no production caller (the
  generation-start path uses `markGenerationStartFailed`), so `bunx knip` will
  report it as dead code · fix: remove it from the interface and the class, and
  update spec 13 Contracts, or note in the PR that it is kept for spec 99. → not
  fixed: removing it would mean editing the spec and the shared in-memory fake,
  which is frozen (minor; lead's call).

## Checked and fine

- Spec coverage: R1–R18 are each built at a traceable line, and every TP01–TP28
  row has an asserting test (TP10 is covered except for the line in F1). Nothing
  out of scope was built (no web/mobile change, no bulk backfill,
  `PlanCodeGenerationSummary` unchanged). The R14 CASE expression deviation is
  documented and correct (TP27 passes against Postgres).
- Security and tenancy: all eight routes read the session through
  `requireSessionUserId` (401). Every code_generation/plan query filters by
  `userId`. Restore and SSE answer 404 for another user's id. Project lookups
  take a `projectId` from a row already scoped to the user. Logs carry ids only,
  and the existing zod schemas still validate inputs.
- Concurrency: the advisory lock plus `turn_one_active_per_project_idx` gives
  one project and one generation for parallel first approves (TP23 green on
  Postgres). The backfill claim `UPDATE … WHERE project_id IS NULL` with
  rollback of the loser keeps exactly one project (TP21 green).
