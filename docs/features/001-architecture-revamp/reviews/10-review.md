# Review 10 — Projects read API and resumable project SSE

Base 347f6ea · files 19 (4 modified, 15 untracked) · tier standard

Checks run:
`bun test apps/backend/src/shared/sse apps/backend/src/modules/projects` → 60
pass / 1 fail (TP29, Postgres reachable);
`bunx turbo run check-types --filter=backend` → pass;
`bash .claude/scripts/repo-checks.sh <wt> 347f6ea` → `OK`. Lint does not cover
Bun services. Full CI chain was not run (only the standard-tier owned set).

## Findings

- **F1 · blocker · correctness / spec coverage**
  `apps/backend/src/modules/projects/repositories/project-read.repository.ts:212-226`
  — intent: `before` paging returns every turn exactly once (R4, TP29). ·
  failure: three turns at `09:00:00.123100`, `.123300` and `.123500` with
  `limit=1`. Page 1 returns t2 and the client sends back `before=…00.123Z`.
  `date_trunc('milliseconds', created_at) < '…00.123'` drops t1 and t0 for good,
  so the client never sees those turns. TP29 is red (received `[t2]`, expected
  `[t2,t1,t0]`). The decisions.md "Dispute TP29" entry is right: pages 2 and 3
  get identical inputs (`before`, `limit`) but must return different rows, so no
  stateless implementation of the current contract can pass. This is a contract
  defect, not an implementation slip, but a spec TP row stays red and the
  endpoint loses data. `ORDER BY created_at DESC` (line 226) also has no
  tie-breaker, so the order of same-timestamp rows is not deterministic. · fix:
  change the contract to a keyset cursor. Either `before` becomes an opaque
  `"<createdAt µs ISO>|<turnId>"` string, or a `beforeTurnId` is added next to
  `before`. Then query
  `WHERE (created_at, id) < ($ts, $id) ORDER BY created_at DESC, id DESC LIMIT $n`
  on full-precision `created_at`, and update `ListTurnsQuerySchema`, the
  `TurnsListResponseData` DTO (e.g. `nextCursor`) and TP29 in the same PR. If
  the contract change is deferred, list TP29 as an open blocker in the PR body.

  → not fixed: needs a spec 10 contract change (keyset cursor in
  `ListTurnsQuerySchema`, `TurnsListResponseData`, frozen TP29); outside the
  fixer's remit per lead verification. TP29 stays red (still receives `[t2]`).

- **F2 · blocker · security/spec (R3)**
  `apps/backend/src/modules/projects/controllers/project-events.controller.ts:38-40,46`
  — intent: every spec 10 route answers 404 `Project not found.` for a missing,
  foreign **or archived** project (R3, Decisions "Archived projects count as
  missing (404) for every read route"). · failure: the events route checks
  ownership with `requireProjectOwnedByUser`
  (`shared/projects/project-ownership.repository.ts:21-24`), which filters only
  by `id` and `userId` and never by `archived_at`. When the owner opens
  `GET /api/projects/<archivedId>/events`, they get `200 text/event-stream` and
  live events, while `GET /api/projects/<archivedId>` answers 404. Changes item
  7 tells you to use this helper, so the spec contradicts itself, but R3 is the
  requirement. TP28 has no archived case, so no test catches it. · fix: default
  `requireOwnedProject` to `projectReadService`'s owner check, e.g. a public
  `requireReadableProjectForUser` that wraps `findProjectForUser` (it already
  hides archived projects), or add an `archivedAt IS NULL` variant to the shared
  ownership helper. Add a TP28 case "an archived project answers 404 and opens
  no stream".

  → fixed in
  apps/backend/src/modules/projects/controllers/project-events.controller.ts:38-42
  (default owner check now `projectReadService.requireReadableProjectForUser`)
  and apps/backend/src/modules/projects/services/project-read.service.ts:239-242
  (new public guard over `findProjectForUser`, excludes archived);
  `requireProjectOwnedByUser` unchanged for other callers (test:
  apps/backend/src/modules/projects/controllers/project-events-archived.controller.test.ts::project
  events controller with its default owner check > an archived project answers
  404 Project not found and opens no stream; also ::project read service
  readable-project guard > an archived project of the owner is not found). Red
  before fix: 200, green after.

- **F3 · minor · data**
  `apps/backend/src/modules/projects/repositories/project-read.repository.ts:212-215`
  — intent: `before` paging is cheap through `turn_project_created_idx` (spec
  Decisions). · failure: wrapping the column in `date_trunc(...)` makes the
  predicate non-sargable. The index cannot bound the range, so Postgres walks
  every newer turn of the project backwards and filters them. `before` is always
  millisecond-aligned (`new Date(iso)` drops sub-ms digits), so
  `date_trunc(created_at) < before` gives exactly the same rows as
  `created_at < before`. The truncation adds cost and no meaning. · fix: use
  `lt(turn.createdAt, input.before)`. The F1 keyset fix replaces this line
  anyway.

  → fixed in
  apps/backend/src/modules/projects/repositories/project-read.repository.ts:210-212
  (`lt(turn.createdAt, input.before)`, `sql` import dropped) (test: existing
  TP15/TP20 pass; TP29 result unchanged, still `[t2]`, F1).

- **F4 · minor · layers (shared code)**
  `apps/backend/src/modules/projects/services/project-read.service.ts:53` —
  intent: map the text `tech_stack` column to `TechStack`. · failure:
  `row.techStack as TechStack` is an unchecked cast. A legacy or unknown value
  reaches the client typed as a valid stack, while `isTechStack` already exists
  (`packages/shared-types/src/index.ts:41`,
  `packages/service-integrations/src/constants/app.ts:42`) and spec 11 narrows
  with it. That leaves two ways to do one thing. · fix: narrow with
  `isTechStack` and throw `InternalServerError` on an unknown value, as spec
  11's guard does.

  → fixed in
  apps/backend/src/modules/projects/services/project-read.service.ts:48-56
  (`isTechStack` narrowing, `InternalServerError` on unknown) (test:
  apps/backend/src/modules/projects/services/project-read-service-guards.test.ts::project
  read service guards > a project row with an unknown tech stack fails with
  InternalServerError). Red before fix, green after.

- **F5 · minor · layers**
  `apps/backend/src/modules/projects/controllers/project-read.controller.ts:13,42,54`
  and `services/project-read.service.ts:27,41-46` — intent: the default limit of
  50 is a single business rule. · failure: the controller defines its own
  `DEFAULT_LIST_LIMIT = 50` and fills it in, so the service's default only
  applies to `NaN`. If one constant changes and the other does not, the routes
  and the service disagree. · fix: pass `query.limit ?? null` (or `undefined`)
  and let the service own the default and the clamp. Make the service input
  `limit: number | null`.

  → fixed in
  apps/backend/src/modules/projects/controllers/project-read.controller.ts:40,52
  (passes `query.limit ?? null`, controller constant removed) and
  apps/backend/src/modules/projects/services/project-read.service.ts:40-46,170,188
  (`limit: number | null`, service owns default 50 and clamp) (test:
  apps/backend/src/modules/projects/services/project-read-service-guards.test.ts::project
  read service guards > without a limit the service returns the newest 50
  turns).

- **F6 · minor · tests (frozen spec 00 test)**
  `apps/backend/src/modules/projects/routes/projects.routes.test.ts:41-53,79-86`
  — intent: apply spec 10 Q10 and narrow TP30 to the routes that are still
  stubbed. · judgement: the change is **justified**. Q10's stated default is
  that `/feature-execute` narrows TP30's table, the file sits outside
  `tests/10-tests.sha`, decisions.md (Spec 10 · Execute) records it, and the
  remaining 400-validation assertions (`revisions/nope`, `turns?limit=0`,
  `revisions?limit=101`, `events?lastEventId=abc`) still run against the
  production router. Two gaps remain. (a) Nothing now proves that the production
  `projectsRouter` mounts the seven spec 10 routes. TP21 and TP28 build their
  own `Router`, so a dropped `projectsRouter.get('/api/projects', …)` line would
  pass every test. (b) The rewritten "valid id reaches the stub" case now points
  at spec 12's `GET …/preview`, which goes red again when spec 12 lands (spec
  12's worktree also edits this table, so expect a conflict). · fix: replace the
  removed rows with "is registered and answers 401 without a session" assertions
  against `projectsRouter`, and note the spec 12 dependency in the test comment.

  → fixed (a) in
  apps/backend/src/modules/projects/routes/projects-read-routes-registered.test.ts::projects
  router spec 10 read routes > GET <path> is registered with its validators and
  handler (7 cases, reads the production `projectsRouter` stack; a 401-over-HTTP
  variant was dropped because the default session reader needs the auth/DB env
  and answered 500 here). (b) not fixed: lives in frozen
  `projects.routes.test.ts`, which stays unchanged.

## Checked and fine

- Spec coverage: R1, R2 and R4–R14 are built per Contracts (stream-id compare,
  fan-out, streamer factory, repository, service, both controller factories,
  learning doc). TP01–TP28 exist and pass. Nothing out of scope (turn creation,
  preview, legacy codegen stream) is built.
- Correctness (SSE): subscribe → buffer → catch-up → legacy → sorted flush →
  live order is correct. `lastSentStreamId` is seeded from the start id (TP22).
  Closing during subscribe or catch-up removes the listener and writes nothing
  more. Subscribe or catch-up failure writes one `stream_error` and ends. Paging
  stops on a short page.
- Errors and validation: `NotFoundError`/`InternalServerError` from
  `errors/api-error`. Query and params are validated by `validateRequest`
  (Express 5 `query` reassigned via `defineProperty`). Subscribe failures are
  logged once in the fan-out and rethrown.
- Security and tenancy: every read query is scoped by `project.user_id` with
  archived rows excluded (`selectProjectsForUser`). Revision lookups are scoped
  by `project_id` after the owner check. Logs carry ids only.
- Data: explicit column selects everywhere, one query for the list (LEFT JOINs
  cannot duplicate rows thanks to `preview_session_one_active_per_project_idx`).
  Indexes exist for each lookup. No migrations. No queries in loops.
- Tests: scenario names, no mock-call assertions, no skip/only (the Postgres
  suite uses `describe.skipIf(!reachable)` per repo rule), error paths covered
  for 401, 404 project, 404 revision and Redis failures.
- Blast radius: the only importers of the changed exports are
  `projects.routes.ts` (same export names) and tests. Backend `check-types`
  passes.
- Repo checks: `repo-checks.sh` prints `OK`.

## Lead verification

- **F1 · confirmed — open (needs contract change).**
  `project-read.repository.ts:212-226` compares
  `date_trunc('milliseconds', created_at) < before`; TP29 run against Postgres
  receives `[t2]`, expected `[t2, t1, t0]`. Pages 2 and 3 get identical
  `(before, limit)` input, so no stateless implementation of the current
  `ListTurnsQuerySchema`/`TurnSummary` contract can pass. The fix changes the
  spec Contracts, `packages/shared-types`, the validator and frozen TP29 —
  outside the fixer's remit (spec and existing tests stay untouched). Left for
  the owner: amend spec 10 to a keyset cursor `(createdAt µs, id)` with
  `ORDER BY created_at DESC, id DESC`, then rerun `/feature-tdd` +
  `/feature-execute` for TP29.
- **F2 · confirmed.** `project-events.controller.ts:38-40` defaults to
  `requireProjectOwnedByUser`, whose query
  (`shared/projects/project-ownership.repository.ts:20-24`) filters `id` and
  `user_id` only; R3 (spec line 36) names archived projects for "every route of
  this spec". An owner gets a live stream for an archived project while
  `GET /api/projects/:id` answers 404.
- F3–F6: minors, as written. Fixer may take F3–F5 and F6(a) (as a new test file;
  the frozen spec 00 test stays as is).

## Result

Findings: 2 blockers, 0 majors, 4 minors.

- F1 · blocker · confirmed · **open**. Needs a spec 10 contract change (keyset
  cursor `(createdAt µs, id)`), so TP29 stays red.
- F2 · blocker · confirmed · fixed.
  `projectReadService.requireReadableProjectForUser` is now the events route's
  default owner check, and a new test,
  `controllers/project-events-archived.controller.test.ts`, failed before the
  fix and passes after it.
- F3 · minor · fixed: plain `lt(turn.createdAt, before)`.
- F4 · minor · fixed: `isTechStack` guard plus `InternalServerError`, with the
  new test `services/project-read-service-guards.test.ts`.
- F5 · minor · fixed: the service owns the default limit.
- F6 · minor · (a) fixed with the new test
  `routes/projects-read-routes-registered.test.ts`; (b) open, because it lives
  in the frozen spec 00 `projects.routes.test.ts`, which goes red when spec 12
  lands.

Verify (worktree 10, after the fixes):

- `bunx turbo run lint --filter='!mobile'` → pass. Bun services have no lint
  script, so the backend is not linted.
- `bun run format:check` → fail ("Code style issues found in 45 files"). The
  same 45 files already failed at base 347f6ea. The only file listed under
  `modules/projects` and `shared/sse` is the frozen spec 00
  `projects.routes.test.ts`.
- `bunx turbo run check-types --filter='!mobile'` → pass (19/19).
- `bun test` → fail: 208 pass, 1 fail (TP29, which is F1). The 4 out-of-scope
  failures from execute did not recur. Postgres was reachable.
- `bunx turbo run build --filter='!mobile'` → pass (6/6).
- `bash .claude/scripts/repo-checks.sh <wt> 347f6ea` → OK.
- `guard-paths.sh frozen … tests/10-tests.sha` → OK.
- Mobile checks → not run (no mobile change).
- `bunx knip` → not run (report only).

Note: `project-events-archived.controller.test.ts` uses
`mock.module('@repo/database')`, which stays in effect for the rest of the test
process. The full `bun test` run showed no side effects.

Ready: no. F1 blocker is open.
