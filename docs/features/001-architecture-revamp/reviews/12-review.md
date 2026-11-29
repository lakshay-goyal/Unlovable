# Review 12 — Backend preview API (ensure, heartbeat, status, stop)

Base 347f6ea · files 8 · tier standard

## Findings

- **F1 · major · tests** — _lead: confirmed (tsc TS2769 reproduced at
  270/299/310/375/405/418; helper at service.test.ts:99 has no return type).
  Frozen test: not for the fixer; route to `/feature-tdd` re-snapshot._
  `apps/backend/src/modules/projects/services/project-preview.service.test.ts:99`
  — intent: `expectedEnsureJob()` builds the job the fake queue should hold, for
  `toEqual` comparisons. · failure: the object literal has no type annotation,
  so `payload.kind` widens to `string`. The six
  `expect(queue.enqueuedJobs).toEqual([expectedEnsureJob(…)])` lines (270, 299,
  310, 375, 405, 418) then fail `tsc` with TS2769.
  `bunx turbo run check-types --filter=backend` fails, so the Full verify (CI)
  is red even though all 58 runtime tests pass. Production code has no type
  errors. · fix: the test file is frozen, so this goes back to the test author
  through `/feature-tdd`. Give the helper the return type
  `EnqueueJobInput<PreviewJobPayload>` (already importable from
  `@repo/durable-job-runtime` / `@repo/shared-types`), or write
  `kind: 'preview.ensure' as const`. Then re-snapshot `tests/12-tests.sha` and
  rerun check-types. → not fixed: frozen test file
  (`project-preview.service.test.ts`); route to `/feature-tdd` to add the helper
  return type and re-snapshot `tests/12-tests.sha`.

- **F2 · major · blast radius** — _lead: confirmed (spec 10 worktree
  projects.routes.test.ts:78–85 expects 501 on GET …/preview). Lives in the spec
  10 branch, not fixable here; resolve at merge (T99)._
  `../001-architecture-revamp-10/apps/backend/src/modules/projects/routes/projects.routes.test.ts:79`
  — intent: spec 10 moved its TP29 case "a valid project id reaches the stub"
  onto `GET /api/projects/:projectId/preview` and expects a `501` naming spec 12
  (decisions.md, spec 10 execute notes). · failure: this diff swaps that stub
  for the real controller (`project-preview.controller.ts:27-31`). Once branches
  10 and 12 are both merged, the request reaches `requireSessionUserId` and
  answers `401`, not `501`, so the test fails on the merged branch. The spec 12
  branch passes only because spec 10's change is not on it. · fix: during the
  10/12 merge, point that TP29 case at a route that is still a `501` stub after
  every merged spec. If no stub is left, change the case to "a valid project id
  passes validation" and assert `status !== 400`. Record the change in
  decisions.md, because the file sits outside both test snapshots. → not fixed:
  lives in the spec 10 branch (`projects.routes.test.ts` there); resolve during
  the 10/12 merge (T99).

- **F3 · major · spec coverage (docs)** — _lead: confirmed (73 lines; §10 needs
  80–200 with six sections). Fixer._ `docs/learn/12-backend-preview-api.md:1` —
  intent: the learning note that spec 12 § Learning note and coding-style.md §
  10 require. · failure: the note has 73 lines (the rule asks for 80–200). Four
  of the six required parts are missing: the ASCII flow picture, the files in
  reading order (one line each), a step-by-step walk-through of one request, and
  the try-locally commands (for example the spec's
  `curl -b <cookie> -X POST …/preview/heartbeat` check). The problem paragraph
  is also missing; the closest is one sentence at lines 3-6.
  `docs/learn/00-foundation-and-contracts.md` sets the expected shape (§ 1
  problem … § 8 glossary). · fix: add a "Problem" section (one 24-hour token, a
  new sandbox per restore click, an E2B call on every heartbeat). Add an ASCII
  picture: client → backend → `stream:jobs:preview` → Preview Manager →
  `preview_session`. Add files in reading order (repository → service →
  controller → routes), a walk-through of one heartbeat that resumes a paused
  preview, try-locally commands, and a glossary (heartbeat, idempotent,
  deduplication window, HEAD, reconcile). → fixed in
  docs/learn/12-backend-preview-api.md:1 (156 lines; sections: problem, ASCII
  flow, files in reading order, endpoints, heartbeat walk-through with decision
  table, try locally, glossary) (test: none, docs only; `bunx prettier --check`
  pass)

- **F4 · minor · correctness (clarity)**
  `apps/backend/src/modules/projects/services/project-preview.service.ts:240` —
  intent: enqueue the heartbeat follow-up only when `decideHeartbeatFollowUp`
  says so. · failure: no wrong result. The method checks
  `project.headRevisionId === null` a second time, a rule
  `decideHeartbeatFollowUp` row 1 already owns, and rebuilds the project at line
  246 (`{ ...project, headRevisionId: project.headRevisionId }`) only to narrow
  the type. A reader sees two places deciding "no HEAD → no job", which goes
  against the spec rule that "the service only acts on its answer". · fix:
  narrow once and pass a `ProjectWithHead` in. For example, `HeartbeatFollowUp`
  could carry `revisionId: string` when `shouldEnqueueEnsure` is true (a
  discriminated union), so the service calls `enqueueEnsureJobForHead` with no
  second guard. → not fixed: changing `HeartbeatFollowUp` to a discriminated
  union changes an exported type whose exact shape the frozen service tests
  compare with `toEqual`, and dropping the second guard needs a cast; not
  trivially behaviour-safe, so left as is.

- **F5 · minor · tests**
  `apps/backend/src/modules/projects/routes/projects.routes.test.ts:64` —
  intent: TDD-phase removal of the four spec 12 rows from TP30. · failure:
  `bunx prettier --check` flags this file, so `bun run format:check` in the Full
  verify fails. The base copy at `347f6ea` is also not prettier-clean (spec 11
  TDD notes say the same), so this diff did not cause it, but it touches the
  file and leaves it red. · fix: frozen test, so the test author runs
  `bunx prettier --write` on it through `/feature-tdd` and re-snapshots. Expect
  a trivial merge conflict with spec 11's edit of the same table. → not fixed:
  frozen test file; the test author runs `bunx prettier --write` through
  `/feature-tdd` and re-snapshots.

## Checked and fine

- Spec coverage: R1–R12 built as specified. TP01–TP15 and TP17–TP20 have tests
  that assert behaviour (58 pass across the 4 files under `modules/projects`).
  TP16 was rerun in this review with Postgres reachable on :5434: 4 pass, 0
  skipped. Nothing out of scope was built (no validator, route, rate-limit or
  web changes). The extra `backend.preview.stop.enqueue_failed` log and the lazy
  `@repo/database` constructor are recorded in decisions.md.
- Correctness: `decideHeartbeatFollowUp` matches the 5-row table, including
  `ready` with `revisionId null`. Ensure returns the existing session summary on
  202 (TP17). The stop job id uses the injected clock in epoch seconds. Every
  enqueue is awaited inside its own try/catch.
- Layers: controllers only read the user id and params, call one service method
  and write through `ResponseWriter` (`success` / `accepted`). Guards and queue
  pushes live in the service. Queries live in
  `repositories/project-preview.repository.ts` with an injectable database.
  Shared `requireProjectOwnedByUser`, `previewJobQueue`,
  `buildPreviewEnsureJobId` and `PREVIEW_ENSURE_DEDUPLICATE_SECONDS` are reused.
- Errors and validation: `ConflictError` / `ServiceUnavailableError` /
  `NotFoundError` from `errors/api-error.ts` carry the exact R1/R3/R6 messages.
  Params are validated by the existing route validators. The heartbeat's
  swallowed error is logged (`backend.preview.heartbeat.enqueue_failed`). Raw
  Redis errors never reach the response (TP20).
- Security and tenancy: all four controllers call `readUserId` before any query
  (401). Ownership is checked through `findOwnedProject` before any
  `preview_session` access, and another user's project answers 404 with no job
  (TP03). Logs carry ids and error messages only. No secrets in code.
- Data: no schema change. Both queries hit the partial unique index
  `preview_session_one_active_per_project_idx`, so `LIMIT 1` without `ORDER BY`
  is deterministic and the heartbeat `UPDATE` touches at most one row. No
  queries run in loops.
- Blast radius (within this branch): `projects.routes.ts` imports the same four
  export names. `not-implemented-message.ts` is still used by the turns, events
  and read controllers. No other importers of the new modules.
- Repo checks: `bash .claude/scripts/repo-checks.sh <wt> 347f6ea` prints `OK`.

## Result

Review lead, 2026-11-28. Reviewer: 0 blocker, 3 major, 2 minor. Lead checked all
three majors at the cited lines and confirmed each one.

| ID  | Severity | Status                                                                                                                                                                                                                                                               |
| --- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1  | major    | **open**. The frozen `project-preview.service.test.ts:99` helper widens `kind` to `string`, so tsc reports TS2769 ×6. Fix path: in `/feature-tdd 12`, add the return type `EnqueueJobInput<PreviewJobPayload>` (or use `as const`), then re-snapshot `12-tests.sha`. |
| F2  | major    | **open, merge-time**. The spec 10 branch's TP29 expects 501 on `GET …/preview`. Retarget it when 10 and 12 are merged (T99). Nothing to change in this worktree.                                                                                                     |
| F3  | major    | **fixed**. The learning note grew from 73 to 156 lines and now has all six §10 sections. Lead spot-checked its claims against the code (rate-limit key, messages, 60 s dedup, 30 000 ms interval, log stage).                                                        |
| F4  | minor    | open. Changing it is not trivially safe: it would alter an exported type that frozen tests check.                                                                                                                                                                    |
| F5  | minor    | open. Formatting in the frozen `projects.routes.test.ts` was already wrong at base. Fix with `prettier --write` in `/feature-tdd`.                                                                                                                                   |

Verify (inside worktree, after fix):

- `bunx turbo run lint --filter='!mobile'` → pass. Bun services have no lint
  script, so lint does not cover them.
- `bun run format:check` → fail. 46 files warn: frozen test files
  (`projects.routes.test.ts`, F5) plus files that already warned at base or
  belong to other specs. No new spec 12 production or doc file warns.
- `bunx turbo run check-types --filter='!mobile'` → fail. The 6 errors are all
  TS2769 in `project-preview.service.test.ts` (F1). Production code has none.
- `bun test` → 192 pass / 1 fail. The failure is
  `apps/code-generation-worker/src/declared-dependencies.test.ts` TP20, which
  hit its 5 s timeout under load. Rerun alone, it passes 2/2. This diff makes no
  codeGeneration change.
- `bunx turbo run build --filter='!mobile'` → pass.
- TP16 Postgres integration → pass (4/4; the reviewer ran it with Postgres up).
- Repo checks (`repo-checks.sh … 347f6ea`) → OK.
- Frozen guard (`guard-paths.sh frozen … 12-tests.sha`) → OK.
- Mobile checks → not run (no mobile change). `bunx knip` → not run
  (report-only).

**Ready: no.** Two majors are still open: F1 is in a frozen test and blocks CI,
and F2 can only be resolved at merge.
