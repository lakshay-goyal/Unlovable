# Review 11 — Turns API: edit prompts and revert

Base 347f6ea · files 12 · tier deep

Paths are relative to `apps/backend/src/modules/projects/` unless they start
with `apps/` or `docs/`.

## Findings

- **F1 · major · correctness · confirmed**
  `services/project-revert.service.ts:253` — intent: once the new revision is
  committed, HEAD has already moved, so the revert should still publish, enqueue
  the preview and answer 202. E16 handles this when `markTurnAsCompleted`
  returns `null`. · failure: if `markTurnAsCompleted` throws instead (Postgres
  blip or pool timeout right after `commitRevision` succeeded), the error
  escapes `completeTurn`. The user gets a 500 for a revert that took effect
  (HEAD = new revision). `revision_committed`/`turn_completed` are never
  published and `preview.ensure` is never enqueued, so the preview keeps showing
  the old code. The turn stays `running`, which holds
  `turn_one_active_per_project_idx`: every edit or revert on the project answers
  409 "change in progress" for up to `STALE_TURN_AFTER_MS` (45 min, spec 16).
  The reaper then marks the turn `failed stale_job`, even though its revision is
  HEAD. · fix: wrap the call in `try/catch`, log `backend.turns.revert.failed`
  with `{ userId, projectId, turnId, revisionId }`, and continue with
  `input.turn` exactly as the E16 `null` branch does. Add a test next to TP20
  where `repository.markTurnAsCompleted = async () => { throw … }` and assert
  202-equivalent result, `revision_committed` event and the preview job. → fixed
  in apps/backend/src/modules/projects/services/project-revert.service.ts:254
  (test:
  apps/backend/src/modules/projects/services/project-revert.complete-failure.test.ts::a
  database error while completing the turn still answers with the new revision,
  publishes both events and enqueues the preview)

- **F2 · major · errors · dropped — spec-mandated (R11; frozen TP12/TP18 assert
  `toBe(storageError)`), and the leak comes from the spec 00 `errorHandler`, not
  from spec 11 code. Follow-up: have `errorHandler` answer a fixed 500 message
  for errors that are not `ApiError`s (owner: spec 14 or a separate change).**
  `services/project-revert.service.ts:169`,
  `services/project-revert.service.ts:209` — intent: R11 rethrows unexpected
  load/commit errors so the request ends with 500. · failure: these are raw
  S3/Postgres/`@repo/project-revisions` errors, not `ApiError`s.
  `http/error-handler.ts:71-73` sends `error.message` of any non-`ApiError`
  straight to the client. For example, a
  `RevisionIntegrityError('snapshot sha256 mismatch for projects/<id>/revisions/<rev>/snapshot.xml.gz')`
  or an S3 `AccessDenied … bucket <name>` message reaches the browser. This
  breaks `.claude/rules/backend-layers.md`: "Raw drizzle/pg/Redis errors are
  wrapped before they reach a response." The same path applies to the non-23505
  driver errors rethrown at `repositories/project-turns.repository.ts:304`. ·
  fix: after `markTurnFailed`, throw
  `new InternalServerError('Revert failed. Please try again.')` (keep the
  original as `cause` and in the existing log line). Amend spec 11 R11 and
  TP12/TP18, which today assert `toBe(storageError)`, to expect the wrapped
  `InternalServerError` in the same PR. Alternatively, make the central
  `errorHandler` answer a fixed message for non-`ApiError`s and record that
  decision. → not fixed: dropped by the reviewer (spec-mandated; frozen
  TP12/TP18).

- **F3 · major · tests · confirmed** `services/project-turn-guards.ts:39` —
  intent: a `project.tech_stack` value that is not a `TechStack` stops both
  flows with 500 before any insert (decisions.md § Spec 11 · execute). ·
  failure: no test exercises this branch. Every fixture uses `reactjs` or
  `nextjs`, so a broken check (for example a wrong `isTechStack` import) would
  leave all 46 tests green. CLAUDE.md § Definition of done says "every added or
  changed behaviour has a test … error paths included". · fix: add
  `services/project-turn-guards.test.ts`. Assert that
  `assertProjectHasHeadRevision({ …, headRevisionId: 'rev_1', techStack: 'cobol' })`
  throws `InternalServerError`. Also add a service-level case asserting that no
  turn is stored and no job is enqueued. → fixed in
  apps/backend/src/modules/projects/services/project-turn-guards.test.ts:1
  (test:
  apps/backend/src/modules/projects/services/project-turn-guards.test.ts::a
  project with an unknown tech stack fails with an internal error; ::an edit
  request fails with an internal error, stores no turn and enqueues no job; ::a
  revert request fails with an internal error, stores no turn and enqueues no
  preview). Test-only finding; production code unchanged.

- **F4 · minor · layers** `repositories/project-turns.repository.ts:295` —
  intent: guard against an insert that returns no row. · failure: the data layer
  throws an HTTP error class (`InternalServerError`), but services are the layer
  that maps outcomes to `ApiError` (`.claude/rules/backend-layers.md`: "services
  decide, repositories query"). This also makes the repository import
  `errors/api-error`. · fix: throw a plain
  `Error('Inserting the turn returned no row.')`, or a repository error class,
  and let the service and `errorHandler` treat it as a 500. → not fixed: minor,
  not required for this pass.

- **F5 · minor · errors** `services/project-revert.service.ts:192-195`,
  `services/project-turns.service.ts:180` — intent: the log stages from spec 11
  § Contracts make each outcome searchable. · failure: a HEAD-moved commit
  conflict (R11/E9) is logged only as `backend.turns.revert.failed` with
  `reason: 'conflict'`. Meanwhile `backend.turns.revert.conflict` (line 141)
  means "another turn is active", so a search for revert conflicts misses E9. In
  the edit flow, a failed `markTurnAsFailed` is logged under the same
  `backend.turns.create.enqueue_failed` stage as the queue error. The second
  line is indistinguishable from a second enqueue failure, and it hides that the
  turn is stuck `queued` until the reaper runs. · fix: log
  `backend.turns.revert.conflict` with `reason: 'head_moved'` in the
  `RevisionConflictError` branch. Log the failed-status write with a distinct
  field (`step: 'mark_failed'`) or stage, and amend the spec's stage list to
  match. → not fixed: minor, not required for this pass.

- **F6 · minor · layers** `services/project-turns.service.ts:52`,
  `services/project-revert.service.ts:58` — intent: format an unknown error for
  logs. · failure: this is the third copy of `errorMessageOf`; the first is
  `apps/backend/src/shared/events/backend-event-publisher.ts:13`. CLAUDE.md asks
  for one way to do each thing and for shared code to be reused. · fix: export
  it once, for example from `apps/backend/src/utils/error-message.ts`, and
  import it in all three places. → not fixed: minor, not required for this pass.

- **F7 · minor · tests**
  `repositories/project-turns.repository.integration.test.ts:148` — intent: TP15
  checks that a running revert turn completes once. · failure: the test inserts
  a `running` turn for `projectId` and only succeeds because the previous test
  moved its queued turn to `failed`. Run it alone
  (`bun test … -t "completes once"`), or let the previous test fail before line
  137, and it throws `ActiveTurnAlreadyExistsError` instead of testing what its
  name says. · fix: give each test its own project row, created in the test or
  in a `beforeEach`, so the one-active-turn slot is never shared between tests.
  → not fixed: minor, not required for this pass (would also edit a frozen test
  file).

## Checked and fine

- Spec coverage: R1–R13 are implemented in the order spec 11 § Changes gives.
  TP01–TP22 each have a test that asserts behaviour (manifest rows match).
  Nothing out of scope was built (no cancel, no thread creation, no LLM work).
- Security and tenancy: both controllers call `requireSessionUserId`.
  `findOwnedProjectForTurns` filters by `user_id` and `archived_at IS NULL`.
  Thread and revision lookups are scoped by `project_id`. The message is capped
  at 4000 characters by `CreateTurnBodySchema`. No message text is logged and no
  secrets appear in code or logs.
- Data: no schema or migration changes. Lookups use existing indexes
  (`thread_project_created_idx`, the revision PK,
  `turn_one_active_per_project_idx`). Status writes are conditional
  (`status = 'running'` / `IN ('queued','running')`). There are no queries in
  loops. The `preview.ensure` job is deduplicated by `buildPreviewEnsureJobId` +
  `PREVIEW_ENSURE_DEDUPLICATE_SECONDS`.
- Blast radius: the controller exports keep their names and are used only by
  `routes/projects.routes.ts`. `not-implemented-message.ts` is still used by
  three other controllers. The spec 00 route-table rows for spec 11 were removed
  and are covered by `controllers/project-turns.controller.test.ts`.
  `check-types --filter=backend` passes.
- Repo checks: `bash .claude/scripts/repo-checks.sh <wt> 347f6ea` printed `OK`.
- Verification run by the reviewer: `bun test apps/backend/src/modules/projects`
  passed (46 tests, 5 files).
  `bun test apps/backend/src/modules/projects/repositories` passed (3 tests; ran
  against local Postgres, not skipped).
  `bunx turbo run check-types --filter=backend` passed. Not run: full lint,
  format:check, root `bun test` and build (outside review scope).

## Result

Findings: 0 blocker · 3 major · 4 minor.

- F1 · major · confirmed → **fixed**. `completeTurn` catches a failed
  `markTurnAsCompleted`, logs `backend.turns.revert.failed` with `revisionId`,
  and carries on like the E16 `null` branch. Red then green test:
  `services/project-revert.complete-failure.test.ts`.
- F2 · major · **dropped**. R11 and the frozen TP12/TP18 require the raw error
  to be rethrown. The leak is in the spec 00 `errorHandler`
  (`http/error-handler.ts:71-73`). **Follow-up:** make `errorHandler` answer a
  fixed 500 message for errors that are not `ApiError`s (spec 14 or a separate
  change).
- F3 · major · confirmed → **fixed**. `services/project-turn-guards.test.ts`
  covers the guard plus the edit and revert flows: no turn stored, no job
  queued, no event published. The tests were shown to catch a disabled
  `isTechStack` check.
- F4–F7 · minor · open (optional; F7 would mean editing a frozen test).

Verify (inside the worktree, after the fix):

- `bunx turbo run lint --filter='!mobile'` → pass. Bun services have no lint
  script, so the backend is not covered.
- `bun run format:check` → fail (45 files flagged, none changed by spec 11).
  `prettier --check` on `modules/projects` and `docs/learn/11-*` passes.
- `bunx turbo run check-types --filter='!mobile'` → pass.
- `bun test` → the first run used the default 5 s timeout and hung after
  `packages/database/src/migrations.integration.test.ts` TP06/TP38 timed out
  (known flake, logged at execute). The rerun with `bun test --timeout 60000`
  passed: 186 pass, 0 fail.
- `bunx turbo run build --filter='!mobile'` → pass (6/6).
- Mobile checks → not run (no mobile change). `bunx knip` → not run
  (report-only).
- `repo-checks.sh <wt> 347f6ea` → OK.
  `guard-paths.sh frozen … tests/11-tests.sha` → OK.

Ready: yes (0 blockers, 0 majors open; F2 follow-up and F4–F7 listed for the PR
body).
