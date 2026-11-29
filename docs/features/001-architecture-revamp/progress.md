# Progress — 001-architecture-revamp

Append-only. Format: date · stage · result.

## 2026-11-28 · init

Requirements (P-ids), in the PRD's words. Every task, spec and test cites these.

- **P1** Generate the entire spec set for the architecture suggested in
  `docs/architecture-revamp.html`, focused on the software architecture rather
  than the AI agents' flow.
- **P2** The user can generate an application that is properly connected with
  E2B sandboxes.
- **P3** The sandbox heartbeat keeps the sandbox open for the session: as long
  as the user is actively present on the page, the sandbox stays open.
- **P4** The user can update an existing application from a prompt; the change
  is generated in Git diff format and applied on top of the existing
  application.
- **P5** Keep the history of every update: the entire conversational history and
  the changes made at each step.
- **P6** Improve the interconnectivity of the services and their fault
  tolerance: jobs are not lost, sandboxes are not stopped or orphaned wrongly,
  every API call works, and the server-side streaming of responses to the
  frontend is reliable.
- **P7** Resolve the edge cases and gaps listed in the architecture document.
- **P8** Make the architecture easy to change, so better responses from MCP
  calls, tool calling, skills and website crawling can be added later (seams
  now, agent flow later).
- **P9** Specs run in parallel worktrees with no interdependency; anything
  shared lives in a spec labelled 0 that runs first.
- **P10** Each spec is in depth: every implementation detail and every backend
  change is written down.
- **P11** Focus on the backend; the frontend changes only where unavoidable.
- **P12** Each spec changes the application incrementally, making one service
  fault-tolerant and production-ready at a time.
- **P13** Code is beginner-friendly: simple, no unrequired complexity, long
  descriptive names for functions and classes, and the reader understands the
  system after each spec.

## 2026-11-28 · explore

Apps touched: backend, codeGeneration, planGeneration, planOrchestrator,
codegenOrchestrator, web (optional spec only). Packages touched: db, types,
config, pipeline-runtime, api-client; new packages artifact-xml, revisions.
Seams: 14 (see contracts.md). Open questions: 5 (see decisions.md). Files:
context.md, contracts.md.

## 2026-11-28 · workflow

20 tasks: T00 (wave 0, sequential), T01–T17 (wave 1, parallel), T99 (wave 2,
after merge). Deep tasks: T00, T01, T03, T05, T06, T07, T08, T09, T11, T13, T14.
See workflow.md.

## 2026-11-28 · spec

All 19 specs written; `check-spec.sh` prints OK for each. Cross-spec ownership
check (Changes lists of 01–17): no path claimed twice, no forbidden shared file.
Spec-00 gaps reported by spec writers were patched into spec 00 before wave 1
(named `ServiceConfiguration` type, `StopPreviewResponseData`,
`PlanCodeGenerationSummary.projectId`, exported revision error classes, service
names for the secrets check, plan-worker side-effect import, stub-assertion test
placement, live-event field stripping rule).

| Spec                                       | R   | TP  |
| ------------------------------------------ | --- | --- |
| 00 foundation-contracts                    | 17  | 37  |
| 01 durable-queues-and-event-streams        | 18  | 23  |
| 02 artifact-xml-package                    | 16  | 20  |
| 03 revision-storage-and-commit             | 14  | 18  |
| 04 search-replace-edit-engine              | 11  | 16  |
| 05 reliable-llm-stream-client              | 15  | 25  |
| 06 codegen-create-worker                   | 15  | 23  |
| 07 codegen-edit-and-repair-worker          | 16  | 29  |
| 08 preview-manager-worker                  | 20  | 31  |
| 09 preview-presence-keepalive              | 13  | 23  |
| 10 backend-projects-read-api               | 14  | 21  |
| 11 backend-turns-api                       | 13  | 16  |
| 12 backend-preview-api                     | 12  | 16  |
| 13 backend-legacy-plans-bridge             | 18  | 22  |
| 14 security-limits-readiness               | 11  | 18  |
| 15 plan-worker-reliability                 | 9   | 11  |
| 16 orchestrators-maintenance               | 12  | 12  |
| 17 web-edit-and-presence-wiring (optional) | 7   | 7   |
| 99 integration-and-cleanup                 | 11  | 11  |

Tooling: `.claude/skills/feature-spec/scripts/check-spec.sh` now joins bullets
that prettier wraps at 80 columns (repo `.prettierrc` sets `proseWrap: always`
for markdown).

- worktree 01 ·
  /Users/lakshay.goyal/Desktop/Learning/profile/Unlovable-worktrees/001-architecture-revamp-01
  · feat/001-architecture-revamp-01 · base main @ de6286e
- worktree 14 ·
  /Users/lakshay.goyal/Desktop/Learning/profile/Unlovable-worktrees/001-architecture-revamp-14
  · feat/001-architecture-revamp-14 · base feat/001-architecture-revamp-00 @
  347f6ea (fast-forwarded from main @ de6286e)
- worktree 05 ·
  /Users/lakshay.goyal/Desktop/Learning/profile/Unlovable-worktrees/001-architecture-revamp-05
  · feat/001-architecture-revamp-05 · base feat/001-architecture-revamp-00 @
  de6286e
- worktree 04 ·
  /Users/lakshay.goyal/Desktop/Learning/profile/Unlovable-worktrees/001-architecture-revamp-04
  · feat/001-architecture-revamp-04 · base main @ de6286e
- worktree 09 ·
  /Users/lakshay.goyal/Desktop/Learning/profile/Unlovable-worktrees/001-architecture-revamp-09
  · feat/001-architecture-revamp-09 · base main @ de6286e
- worktree 06 ·
  /Users/lakshay.goyal/Desktop/Learning/profile/Unlovable-worktrees/001-architecture-revamp-06
  · feat/001-architecture-revamp-06 · base feat/001-architecture-revamp-00 @
  347f6ea worktree 11 ·
  /Users/lakshay.goyal/Desktop/Learning/profile/Unlovable-worktrees/001-architecture-revamp-11
  · feat/001-architecture-revamp-11 · base feat/001-architecture-revamp-00 @
  347f6ea worktree 12 ·
  /Users/lakshay.goyal/Desktop/Learning/profile/Unlovable-worktrees/001-architecture-revamp-12
  · feat/001-architecture-revamp-12 · base feat/001-architecture-revamp-00 @
  347f6ea
- worktree 02 ·
  /Users/lakshay.goyal/Desktop/Learning/profile/Unlovable-worktrees/001-architecture-revamp-02
  · feat/001-architecture-revamp-02 · base feat/001-architecture-revamp-00 @
  347f6ea worktree 03 ·
  /Users/lakshay.goyal/Desktop/Learning/profile/Unlovable-worktrees/001-architecture-revamp-03
  · feat/001-architecture-revamp-03 · base feat/001-architecture-revamp-00 @
  347f6ea
- worktree 07 ·
  /Users/lakshay.goyal/Desktop/Learning/profile/Unlovable-worktrees/001-architecture-revamp-07
  · feat/001-architecture-revamp-07 · base feat/001-architecture-revamp-00 @
  347f6ea worktree 13 ·
  /Users/lakshay.goyal/Desktop/Learning/profile/Unlovable-worktrees/001-architecture-revamp-13
  · feat/001-architecture-revamp-13 · base feat/001-architecture-revamp-00 @
  347f6ea
- worktree 10 ·
  /Users/lakshay.goyal/Desktop/Learning/profile/Unlovable-worktrees/001-architecture-revamp-10
  · feat/001-architecture-revamp-10 · base feat/001-architecture-revamp-00 @
  347f6ea
- worktree 08 ·
  /Users/lakshay.goyal/Desktop/Learning/profile/Unlovable-worktrees/001-architecture-revamp-08
  · feat/001-architecture-revamp-08 · base feat/001-architecture-revamp-00 @
  347f6ea
- worktree 15 ·
  /Users/lakshay.goyal/Desktop/Learning/profile/Unlovable-worktrees/001-architecture-revamp-15
  · feat/001-architecture-revamp-15 · base feat/001-architecture-revamp-00 @
  347f6ea
- worktree 17 ·
  /Users/lakshay.goyal/Desktop/Learning/profile/Unlovable-worktrees/001-architecture-revamp-17
  · feat/001-architecture-revamp-17 · base feat/001-architecture-revamp-00 @
  347f6ea
- tdd 12 · 2026-11-28 · 20 TP rows (TP17–TP20 added from edge-case-finder), all
  red on missing service/repository/controller symbols · 40 unit tests + 4
  integration (skip without Postgres) · Q3–Q7 added to spec · spec 00 routes
  test TP30 spec-12 rows removed · manifest `tests/12-manifest.md`, snapshot
  `tests/12-tests.sha`

## 2026-11-28 · tdd 04

Worktree 04 was created on `main` without spec 00; fast-forwarded (clean, no
commits) to `feat/001-architecture-revamp-00`. **worktree 04 base is now
`347f6ea`** (supersedes the `de6286e` line above). edge-case-finder: 12 cases; 9
became TP17–TP25 in spec 04, the rest plus 5 untraced cases became Q3–Q10. Spec
Changes 5–6 clarified (overlap counting, literal insert, trailing-newline and
leading-blank rules). `check-spec.sh` OK. Rows written 25, red 25 (6 files fail
on not-yet-created modules, 19 tests on `NotImplementedYetError` stubs). Guard
`tests` OK; snapshot `tests/04-tests.sha` (17 files). Manifest
`tests/04-manifest.md`. Next: `/feature-execute 001-architecture-revamp 04`.

## 2026-11-28 · tdd 14

24 TP rows (18 + TP19–TP24 from edge-case finder), 24 red across 8 test files (0
pass, 8 fail; every file fails on a missing contracted export/module). Guard
`tests` OK; snapshot `tests/14-tests.sha` (8 files). Manifest
`tests/14-manifest.md`. Spec 14 gained Q4–Q10. Next:
`/feature-execute 001-architecture-revamp 14`.

## 2026-11-28 · tdd 11

22 TP rows (TP17–TP22 added from edge-case-finder), all red on missing modules
(`project-turns.repository`, `project-turns.service`, `project-revert.service`).
Spec amended: R11 (`EmptyRevisionError` → `no_changes` 409, load failure →
`internal_error`), E13 corrected, E14–E18, Q3–Q6, fixture path. Test files: 2
service tests, controller test, Postgres integration test, in-memory fake, and
spec 00 routes test (spec 11 rows dropped). Guard OK; snapshot
`tests/11-tests.sha` (6 files). Manifest `tests/11-manifest.md`. Next:
`/feature-execute 001-architecture-revamp 11`.

## 2026-11-28 · tdd 03

27 TP rows (18 + 9 from edge-case-finder: TP19–TP27), 8 test files. 25 rows red
(missing Contracts modules), 2 rows skipped (TP17, TP18: Postgres unreachable;
TP18 also gated on spec 02 codec). Open questions added: Q3 (missing snapshot
blob error), Q4 (`..` substring vs segment). Guard OK; snapshot
`tests/03-tests.sha`. Manifest `tests/03-manifest.md`.

## 2026-11-28 · tdd 02

Rows 26 (TP01–TP26; TP21–TP26 added from the edge-case finder), red 26.
`bun test packages/generated-artifact-xml`: 76 tests, 67 fail, 9 pass (TP20
`typeof` guards, green by design — decisions.md). Guard `tests` OK; 21 test
files snapshotted to `tests/02-tests.sha`. Open questions added to spec 02:
Q3–Q11. Manifest: `tests/02-manifest.md`. Next:
`/feature-execute 001-architecture-revamp 02`.

## 2026-11-28 · tdd 06

29 TP rows (TP01–TP29; TP24–TP29 added from edge-case finder), 46 tests in 5
files + 3 fixtures + 4 `__test-helpers__` files, all red (missing module or
export). Guard OK; snapshot `tests/06-tests.sha` (12 files). Open questions
Q3–Q9 added to spec 06. TP23 needs Postgres (Docker was down). Next:
`/feature-execute 001-architecture-revamp 06`.

- tdd 15 · 2026-11-28 · 17 TP rows (TP12–TP17 added from edge-case finder), 49
  tests in 4 files + 2 helpers under `worker/__tests__/` · all red (8 model
  tests on missing export; processor/consumer/integration files on missing
  modules/exports) · guard OK · snapshot tests/15-tests.sha · open questions
  Q3–Q6 · next: /feature-execute 001-architecture-revamp 15
- worktree 09 · re-based (fast-forward) onto feat/001-architecture-revamp-00 @
  347f6ea; BASE for spec 09 is now 347f6ea
- tdd 09 · 27 TP rows (TP24–TP27 added from edge-case finder), 6 test files, all
  red (missing modules/exports; 36 assertion failures against typed stubs, TP23
  skips without Postgres) · open questions Q3–Q7 · manifest tests/09-manifest.md
  · snapshot tests/09-tests.sha · next: /feature-execute 001-architecture-revamp
  09
- worktree 05 fast-forwarded to feat/001-architecture-revamp-00 @ 347f6ea (was
  created before spec 00 landed); BASE 347f6ea

## 2026-11-28 · tdd 05

30 TP rows (TP26–TP30 added from edge-case finder), 51 tests in 5 files, all red
on missing symbols (`OpenRouterLlmStreamClient`, `sse-line-reader`,
`openrouter-chunk-parser`, `llm-model-fallback`, `llm-call-ledger-repository`).
Integration TP25 skips without Postgres. Guard OK; snapshot `tests/05-tests.sha`
(16 files). Open questions: Q3, Q4 (spec 05). Manifest: `tests/05-manifest.md`.
Next: `/feature-execute 001-architecture-revamp 05`.

## 2026-11-28 · tdd 01

Worktree 01 fast-forwarded to spec 00 (`347f6ea`), now its BASE. 30 TP rows
(TP24–TP30 added from edge-case finder), 45 tests in 6 files: 40 red (stub
`NotImplementedYetError` or missing parser exports), 5 skip without Redis (TP01
real half, TP20, TP23, TP28, TP30). Types pass. Guard OK; snapshot
`tests/01-tests.sha` (8 files). Open questions: Q3–Q8 (spec 01). Manifest:
`tests/01-manifest.md`. Next: `/feature-execute 001-architecture-revamp 01`.

## 2026-11-28 · tdd 13

Worktree 13 created (base `feat/001-architecture-revamp-00` @ 347f6ea).
edge-case-finder returned 9 cases: TP23–TP28 added, Q3–Q7 opened, Q8
(constructor shapes) added. 12 test files (11 test + 1 shared in-memory fake),
23 tests run by `bun test apps/backend/src/modules/plans` — 13 fail at file/test
level (8 files fail on missing modules, TP18/TP19/3× TP22 limiter on
assertions), 10 pass today as recorded regression guards. Guard `tests` OK;
snapshot `tests/13-tests.sha` (12 files). Manifest `tests/13-manifest.md`. Next:
`/feature-execute 001-architecture-revamp 13`.

## 2026-11-28 · tdd 10

29 TP rows (TP01–TP21 + edge-case TP22–TP29) → 9 test files in worktree 10, all
red (7 files fail to load: missing modules/exports). Guard `tests` OK, snapshot
`tests/10-tests.sha` (9 files), frozen OK. Reference implementation run: 46/46
green, deleted. Open questions added to spec: Q3–Q10. Next:
`/feature-execute 001-architecture-revamp 10`.

## 2026-11-28 · tdd 08

Worktree 08 created (base `feat/001-architecture-revamp-00` @ 347f6ea). The
edge-case-finder returned 8 cases that trace to R-ids, added as TP32–TP40, plus
3 that trace to none, opened as Q3–Q5; Q6 records the in-memory repository
shape. 9 test files plus 2 `__fixtures__` helpers.
`bun test apps/code-generation-worker/src/features/preview`: 9 files, all red on
missing modules or exports (36 existing codeGeneration tests still pass). Test
code type-checks against the contracts. TP31 has not been run against Postgres
(Docker down). Guard `tests` OK; snapshot `tests/08-tests.sha` (11 files).
Manifest `tests/08-manifest.md`. Next:
`/feature-execute 001-architecture-revamp 08`.

- worktree 07 setup: `bun install`, root `.env` symlinked (the
  `apps/mobile/.env*.example` files are tracked, so they were restored rather
  than symlinked); smoke `bunx turbo run check-types --filter='!mobile'` 19/19
  pass.

## 2026-11-28 · tdd 07

36 TP rows (TP30–TP36 added from edge-case-finder), 36 red, all on missing spec
07 modules/exports; 10 test files + 9 fixtures + 3 `__test-helpers__` (22 files
snapshotted in `tests/07-tests.sha`). Guard `tests` OK after `TEST_RE` gained
`__test-helpers__/` (decisions § Spec 07 · TDD). Open questions: spec Q4 (E13 vs
HEAD check), Q5 (cancel mid-run), Q6 (duplicate delivery while running), Q7
(text choices). Next: `/feature-execute 001-architecture-revamp 07`.

## 2026-11-28 · execute 04

Rows: 24 green, 0 red, 1 disputed (TP05 engine-level CRLF strategy — decisions §
Spec 04 · Execute), 0 stalled. New:
`search-replace/{search-replace-constants, block-match,edit-file-paths,levenshtein-distance,exact-matcher,line-window, whitespace-tolerant-matcher,fuzzy-matcher,apply-patch-edit-to-file}.ts`;
stubs replaced in `apply-file-edits.ts`, `unified-diff.ts`; learning note
`docs/learn/04-search-replace-edit-engine.md`. Guard `frozen` OK. Repo checks
OK.

Verify (worktree 04):

- `bunx turbo run lint --filter='!mobile'` → pass (Bun packages have no lint
  script; `@repo/project-revisions` not linted)
- `bun run format:check` → fail (45 files, all pre-existing from base 347f6ea or
  `.claude/`; none from spec 04 — first: `.claude/agents/code-reviewer.md`)
- `bunx turbo run check-types --filter='!mobile'` → pass
- `bun test` → fail (193 pass, 19 skip, 1 fail: disputed TP05)
- `bunx turbo run build --filter='!mobile'` → pass
- `bunx turbo run check-types lint --filter=mobile` → not run (no mobile change)
- `bunx knip` → not run (report-only, optional)

Next: `/feature-review 001-architecture-revamp 04`.

## 2026-11-28 · execute 12

Worktree `001-architecture-revamp-12`. New:
`projects/repositories/project-preview.repository.ts`,
`projects/services/project-preview.service.ts`,
`docs/learn/12-backend-preview-api.md`; replaced stubs in
`projects/controllers/project-preview.controller.ts`. Rows: 19 green, 0 red, 0
disputed, 0 stalled, 1 not run (TP16, Postgres down). Frozen guard: OK. Repo
checks: OK.

Verify full (inside worktree):

- `bunx turbo run lint --filter='!mobile'` → pass (Bun services have no lint
  script; not covered)
- `bun run format:check` → fail (`[warn] .claude/agents/code-reviewer.md`; 46
  files, all pre-existing or frozen tests: `projects.routes.test.ts`; no new
  spec 12 production/docs file flagged)
- `bunx turbo run check-types --filter='!mobile'` → fail
  (`project-preview.service.test.ts(270,41): error TS2769` — frozen test typing,
  see decisions.md execute notes · spec 12)
- `bun test` → pass (177 pass, 25 skip, 0 fail)
- `bunx turbo run build --filter='!mobile'` → pass
- Mobile checks → not run (no mobile change)
- TP16 integration → not run (Docker daemon down)

Next: fix test typing via `/feature-tdd` re-snapshot, then
`/feature-review 001-architecture-revamp 12`.

## 2026-11-28 · execute 09

Rows: 27 green, 0 red, 0 disputed, 0 stalled (TP23 ran against local Postgres).
New: `presence-constants.ts`, `keepalive-decision.ts`,
`presence-session-repository.ts`, `preview-keepalive-sweeper.ts`; replaced the
`preview-keepalive-loop.ts` stub; rewrote `codegen/sandbox-control-server.ts`;
learning note `docs/learn/09-preview-presence.md`. Guard `frozen` OK;
repo-checks OK. Notes in decisions § Execute notes · spec 09 (Q4 applied, lazy
db, file size).

Verify (worktree 09):

- `bunx turbo run lint --filter='!mobile'` → pass (Bun services have no lint
  script, so codeGeneration is not linted)
- `bun run format:check` → fail (`Code style issues found in 45 files`; all
  already on base 347f6ea, none of spec 09's files; `prettier --check` on spec
  09 files passes)
- `bunx turbo run check-types --filter='!mobile'` → pass
- `bun test` → pass on first run (176 pass / 26 skip, Postgres down); after
  Postgres came up under load ~70, the 5 s default timed out 4–7 spec 00 tests;
  `bun test --timeout 60000` → pass (180 pass / 21 skip / 0 fail)
- `bunx turbo run build --filter='!mobile'` → pass
- mobile checks → not run (no mobile changes)
- `bunx knip` → not run (report only; expect `sandboxHeartbeatTimeoutMs` unused)

Next: `/feature-review 001-architecture-revamp 09`.

## 2026-11-28 · execute 10

Rows: 28 green, 0 red, 1 disputed (TP29 — unsatisfiable with a millisecond
`before` cursor; see decisions.md), 0 stalled. Owned run
`bun test apps/backend/src/shared/sse apps/backend/src/modules/projects`: 60
pass, 1 fail (TP29); Postgres was reachable, so TP20 ran and passed. Guard
`frozen` OK. Repo checks OK. Spec 00 routes test narrowed per Q10. Learning note
`docs/learn/10-reading-history-and-resumable-streams.md` added.

Verify (in worktree 10):

- `bunx turbo run lint --filter='!mobile'` → pass (Bun services have no lint
  script, so backend/workers are not linted)
- `bun run format:check` → fail (`Code style issues found in 45 files`; all
  pre-existing at base 347f6ea, including spec 00 `projects.routes.test.ts`;
  every spec 10 production file and the learning note pass prettier)
- `bunx turbo run check-types --filter='!mobile'` → pass (19/19)
- `bun test` → fail (191 pass, 5 fail: TP29 disputed; plus 4 outside spec 10 —
  codeGeneration TP20 and revisions TP19 dependency-resolution tests, db
  migrations TP05/TP38 timing out at 5 s against local Postgres)
- `bunx turbo run build --filter='!mobile'` → pass (6/6)
- `bunx turbo run check-types lint --filter=mobile` → not run (no mobile change)
- `docker compose up -d postgres redis` → not run (Docker daemon down; a local
  Postgres on :5434 answered instead)

Next: `/feature-review 001-architecture-revamp 10`.

## 2026-11-28 · execute 07

Worktree `001-architecture-revamp-07`. New in
`apps/code-generation-worker/src/features/edits/`:
`context/{context-source-provider,relevance-scoring,import-graph,repo-map,error-path-extraction,repository-files-context-provider,edit-context-builder}.ts`,
`edit-prompts.ts`, `edit-apply-pipeline.ts`, `edit-turn-shared-steps.ts`,
`edit-turn-commit-steps.ts`, `edit-turn-dependencies.ts`; replaced stubs in
`edit-job-processor.ts`, `repair-job-processor.ts`;
`docs/learn/07-codegen-edit-and-repair-worker.md`. Rows: 36 green, 0 red, 0
disputed, 0 stalled (57 tests in 10 files pass). Frozen guard: OK. Repo checks:
OK. Interpretations logged in decisions § Spec 07 · execute.

Verify full (inside worktree):

- `bunx turbo run lint --filter='!mobile'` → pass (Bun services have no lint
  script; codeGeneration not covered)
- `bun run format:check` → fail (`[warn] .claude/agents/code-reviewer.md`; all
  flagged files pre-existing, none from spec 07)
- `bunx turbo run check-types --filter='!mobile'` → pass
- `bun test` → fail (205 pass, 5 fail, 1 error; all outside spec 07:
  `declared-dependencies.test.ts` TP19/TP20 time out at 5 s under load, Postgres
  `migrations.integration.test.ts` TP05/TP38 + hook time out)
- `bunx turbo run build --filter='!mobile'` → pass
- Mobile checks → not run (no mobile change)

Next: `/feature-review 001-architecture-revamp 07`.

## 2026-11-28 · execute 11

Worktree `001-architecture-revamp-11`. New in
`apps/backend/src/modules/projects/`:
`repositories/project-turns.repository.ts`, `services/project-turns.service.ts`,
`services/project-revert.service.ts`, `services/project-turn-guards.ts`;
replaced stubs in `controllers/project-turns.controller.ts`;
`docs/learn/11-asking-for-changes-and-going-back.md`. Rows: 22 green, 0 red, 0
disputed, 0 stalled (46 tests in 5 files pass, TP15 against local Postgres after
`drizzle-kit migrate` on an empty DB). Frozen guard: OK. Repo checks: OK.
Interpretations logged in decisions § Spec 11 · execute.

Verify full (inside worktree):

- `bunx turbo run lint --filter='!mobile'` → pass (4/4; Bun services have no
  lint script, backend not covered)
- `bun run format:check` → fail (`[warn] .claude/agents/code-reviewer.md`; 44
  flagged files, all pre-existing, none from spec 11)
- `bunx turbo run check-types --filter='!mobile'` → pass (19/19)
- `bun test` → fail (176 pass, 6 fail; all outside spec 11:
  `declared-dependencies.test.ts` TP19/TP20 and `migrations.integration.test.ts`
  TP05/TP38 + hook time out at 5 s under load; a dangling pg connection from the
  killed migration test then fails `error-handler.test.ts` TP31. All pass alone:
  the five with `--timeout 60000`, error-handler 3/3 at default)
- `bunx turbo run build --filter='!mobile'` → pass (6/6)
- Mobile checks → not run (no mobile change)
- `bunx knip` → not run (report-only, optional)

Next: `/feature-review 001-architecture-revamp 11`.

## 2026-11-28 · execute 15

Worktree `001-architecture-revamp-15`. New: `worker/plan-job-repository.ts`,
`plan-job-processor.ts`, `plan-job-failure.ts`, `plan-job-dependencies.ts`,
`docs/learn/15-plan-worker-on-a-durable-queue.md`; replaced stub
`plan-job-consumer.ts`; `OpenRouterChatModelWithRequestTimeout` in
`query-intelligence/model.ts`; constants in `config.ts`; deleted `runtime.ts`,
`processor.ts`, `repository.ts`; `worker/index.ts` has no side effect. Rows: 17
green, 0 red, 0 disputed, 0 stalled (TP11/TP15 run on throwaway DB
`unlovable_spec15`: 8 pass). Frozen guard: OK. Repo checks: OK.

Verify full (inside worktree):

- `bunx turbo run lint --filter='!mobile'` → pass (Bun services have no lint
  script; planGeneration not covered)
- `bun run format:check` → fail (`[warn] .claude/agents/code-reviewer.md`;
  pre-existing `.claude/**` files; no spec 15 file flagged)
- `bunx turbo run check-types --filter='!mobile'` → pass
- `bun test` → fail (198 pass, 4 fail; all spec 00 tests in untouched files:
  `declared-dependencies.test.ts` TP19/TP20 time out at 5 s,
  `migrations.integration.test.ts` TP38 + hook; planGeneration 43/43 pass)
- `bunx turbo run build --filter='!mobile'` → pass
- Mobile checks → not run (no mobile change)
- `bunx knip` → not run (report-only)

Next: `/feature-review 001-architecture-revamp 15`.

## 2026-11-28 · execute 14

Rows: 23 green, 0 red, 0 disputed, 0 stalled; TP15 built, not run (Postgres
down). Owned tests: 43 pass, 0 fail, 3 skip (TP15 file). Guard `frozen` OK. Repo
checks OK. Deviation logged: 1 s session-lookup cap in the production rate-limit
middleware (see decisions.md).

Verify (in worktree 14):

- `bunx turbo run lint --filter='!mobile'` → pass (Bun services and
  `packages/service-integrations` have no lint script; not covered)
- `bun run format:check` → fail (`[warn] .claude/agents/code-reviewer.md`; 46
  files, none changed by spec 14; every changed file passes `prettier --check`)
- `bunx turbo run check-types --filter='!mobile'` → pass (19/19)
- `bun test` → fail
  (`codeGeneration dependencies > TP20 … timed out after 5000ms`; 7 fails, all
  in files spec 14 does not touch: codeGeneration and revisions
  declared-dependency timeouts, `packages/database` migration integration tests
  timing out with Docker down. projects router TP30 failed on the first run and
  passes after the session-lookup cap)
- `bunx turbo run build --filter='!mobile'` → pass (6/6)
- Docker integration (`docker compose up -d postgres redis`) → not run (Docker
  daemon down)
- `bunx knip` → not run (report only, optional)

Next: `/feature-review 001-architecture-revamp 14`.

## 2026-11-28 · execute 08

Worktree `001-architecture-revamp-08`. New in
`apps/code-generation-worker/src/features/preview/`: `preview-constants.ts`,
`preview-errors.ts`, `preview-file-sync.ts`, `job-keepalive-ticker.ts`,
`dev-server-controller.ts`, `preview-session-repository.ts`,
`__test-helpers__/in-memory-preview-session-repository.ts`,
`legacy-codegen-preview-mirror.ts`, `preview-job-lock.ts`,
`preview-ensure-job-processor.ts`, `preview-stop-job-processor.ts`; replaced
stubs `e2b-sandbox-gateway.ts`, `preview-job-consumer.ts`;
`docs/learn/08-preview-manager.md`. Rows: 40 green, 0 red, 0 disputed, 0 stalled
(70 tests in 10 files pass; TP31 ran against local Postgres). Frozen guard: OK.
Repo checks: OK. One spec 00 test outside the snapshot disputed
(entry-point-stubs TP28), see decisions § Spec 08 · execute.

Verify full (inside worktree):

- `bunx turbo run lint --filter='!mobile'` → pass (Bun services have no lint
  script; codeGeneration not covered)
- `bun run format:check` → fail (`[warn] .claude/agents/code-reviewer.md`; 45
  flagged files, all pre-existing, none from spec 08)
- `bunx turbo run check-types --filter='!mobile'` → pass
- `bun test` → fail (214 pass, 7 fail: `entry-point-stubs.test.ts` TP28 —
  disputed, spec 00 stub test; the other 6 are `declared-dependencies.test.ts`
  TP19/TP20 and `migrations.integration.test.ts` TP05/TP38/TP06 + hook timing
  out at 5 s under load, 10/10 pass alone with `--timeout 60000`)
- `bunx turbo run build --filter='!mobile'` → pass (6/6)
- Mobile checks → not run (no mobile change)
- `bunx knip` → not run (report-only, optional)

Next: `/feature-review 001-architecture-revamp 08`.

## 2026-11-28 · execute 13

Rows (29): 28 green, 0 red, 1 disputed (TP10 body equality vs random sandbox
token nonce — decisions § Spec 13 · Execute), 0 stalled.
`bun test apps/backend/src/modules/plans`: 49 pass, 1 fail (TP10); repository
integration tests ran against local Postgres (5/5 pass). Guard `frozen` OK. New:
3 repositories, 6 services, learning note
`docs/learn/13-moving-old-endpoints-onto-the-new-model.md`; controller 647 → 118
lines; `code-generation-events.service.ts` deleted.

Verify (in worktree 13):

- `bunx turbo run lint --filter='!mobile'` → pass (Bun services have no lint
  script, so backend is not linted)
- `bun run format:check` → fail (`[warn] .claude/agents/code-reviewer.md`; 47
  files, all pre-existing or frozen test files incl.
  `code-generations.repository.integration.test.ts`; every spec-13 production
  file passes prettier)
- `bunx turbo run check-types --filter='!mobile'` → pass
- `bun test` → fail (198 pass, 5 fail: TP10 dispute + 4 pre-existing 5 s
  timeouts in `packages/database/src/migrations.integration.test.ts` and
  codeGeneration `declared-dependencies` TP20, which also fail standalone in
  untouched paths)
- `bunx turbo run build --filter='!mobile'` → pass (6/6)
- `repo-checks.sh <wt> 347f6ea` → fail (`no-raw-error-in-backend` in frozen test
  helper only)
- `bunx knip` → not run (report-only, not in § Verify full)

Next: `/feature-review 001-architecture-revamp 13`.

## 2026-11-28 · execute 05

Worktree `001-architecture-revamp-05`. New:
`features/llm/{timer-scheduler, sse-line-reader,openrouter-chunk-parser,llm-model-fallback, llm-call-ledger-repository}.ts`;
stub replaced in `openrouter-llm-stream-client.ts`; `service-config.ts` gains
`openRouterSiteUrl`/`openRouterSiteName` (+ `turbo.json`,
`.env.CodeGeneration.example`); learning note
`docs/learn/05-reliable-llm-stream-client.md`. Rows: 30 green, 0 red, 0
disputed, 0 stalled (TP25 ran green against local Postgres :5434). Frozen guard:
OK. Repo checks: OK.

Verify full (inside worktree):

- `bunx turbo run lint --filter='!mobile'` → pass (Bun services have no lint
  script; `apps/code-generation-worker` not covered)
- `bun run format:check` → fail (45 files, all pre-existing from base or frozen
  tests; none from spec 05 — first: `.claude/agents/code-reviewer.md`)
- `bunx turbo run check-types --filter='!mobile'` → pass
- `bun test` → pass (205 pass, 0 fail; an earlier run hit 5 s timeouts in
  spec-00 `declared-dependencies` / `migrations.integration` tests, green in
  isolation — decisions § Spec 05 · Execute)
- `bunx turbo run build --filter='!mobile'` → pass
- `bunx turbo run check-types lint --filter=mobile` → not run (no mobile change)
- `bunx knip` → not run (report-only, optional)

Next: `/feature-review 001-architecture-revamp 05`.

## 2026-11-28 · execute 02

Rows: 26 green, 0 red, 0 disputed, 0 stalled
(`bun test packages/generated-artifact-xml` → 99 pass, 0 fail). Frozen guard
`OK`. Repo checks `OK`. Learning note `docs/learn/02-artifact-xml-package.md`
written. Decisions: `decisions.md` § Spec 02 · Execute.

Verify (in `../Unlovable-worktrees/001-architecture-revamp-02`):

- `bunx turbo run check-types --filter=@repo/generated-artifact-xml` → pass
- `bunx turbo run lint --filter='!mobile'` → pass (artifact-xml has no lint
  script, so lint does not cover it)
- `bun run format:check` → fail (`Code style issues found in 45 files`; all are
  base-commit files from spec 00/specs docs, none in
  `packages/generated-artifact-xml` or `docs/learn`)
- `bunx turbo run check-types --filter='!mobile'` → pass
- `bun test` (root) → fail: hung at 100% CPU after `entry-point-stubs.test.ts`,
  killed after ~10 min; first error
  `migrations against Postgres > TP38 … [20012.17ms]` timeout. Other sessions'
  root runs hung the same way at the same time. Per-workspace runs all pass:
  backend 39, codeGeneration 41, api-client 12, artifact-xml 99, config 16, db
  10, pipeline-runtime 15, revisions 15, types 3 (0 fail).
- `bunx turbo run build --filter='!mobile'` → pass
- `bash .claude/scripts/repo-checks.sh <wt> 347f6ea` → OK
- Mobile checks → not run (no mobile change)

Next: `/feature-review 001-architecture-revamp 02`.

## 2026-11-28 · execute 06

Rows: 29 green, 0 red, 0 disputed, 0 stalled (48 tests in 5 files; TP23 ran
against Postgres from the repo root and passed). Production files:
`create-prompts.ts`, `starter-app-files.ts`, `create-job-repository.ts`,
`create-job-events.ts`, `create-job-processor.ts`,
`create-job-production-wiring.ts`, `codegen-job-consumer.ts` (spec 00 stubs
replaced), `starter-files.ts` header note,
`docs/learn/06-codegen-create-worker.md`. Deviations logged in decisions § Spec
06 · execute. Guard `frozen` OK; `repo-checks.sh <wt> 347f6ea` OK.

- `bunx turbo run lint --filter='!mobile'` → pass (Bun services have no lint
  script; codeGeneration not covered)
- `bun run format:check` → fail (45 files, all pre-existing at base or frozen
  test files, e.g.
  `apps/code-generation-worker/src/config/service-config.test.ts`; no spec 06
  production or doc file flagged)
- `bunx turbo run check-types --filter='!mobile'` → pass
- `bun test` → pass (198 pass, 0 fail, 0 skip). Two earlier runs under load
  average 50–64 hung after `entry-point-stubs.test.ts` and timed out
  `declared-dependencies` TP20 + `migrations.integration` TP38 at 5 s; every
  file passes standalone and the third run was clean.
- `bunx turbo run build --filter='!mobile'` → pass (6/6)
- Mobile checks → not run (no mobile change)
- `bunx knip` → not run (report-only)

Next: `/feature-review 001-architecture-revamp 06`.

## 2026-11-28 · execute 03

Rows: 25 green, 0 red, 0 disputed, 0 stalled, 2 skipped (TP06 needs
`RUN_S3_INTEGRATION_TESTS=1` + bucket; TP18 skips while spec 02's snapshot codec
is a stub). TP17 (3 tests) green against Postgres.
`bun test packages/project-revisions`: 63 pass, 2 skip, 0 fail. Guard `frozen`
OK; `repo-checks.sh` OK. Learning note
`docs/learn/03-revision-storage-and-commit.md`.

Verify (worktree 03):

- `bunx turbo run check-types --filter=@repo/project-revisions` → pass
- `bunx turbo run lint --filter='!mobile'` → pass (revisions and Bun services
  have no lint script, so not covered)
- `bun run format:check` → fail (46 files; failing before spec 03 or frozen
  tests; spec 03's only one is the frozen `create-blob-storage.test.ts`; no spec
  03 production file flagged)
- `bunx turbo run check-types --filter='!mobile'` → pass
- `bun test` → fail (exit 143; first error
  `codeGeneration dependencies > TP20 … timed out after 5000ms`, also fails at
  base 347f6ea; `packages/database` migrations integration tests time out at 5
  s; no `packages/project-revisions` failure)
- `bunx turbo run build --filter='!mobile'` → pass
- mobile checks → not run (no mobile change)

Next: `/feature-review 001-architecture-revamp 03`.

## 2026-11-28 · execute 01

Rows: 30 green, 0 red, 0 disputed, 0 stalled (TP01 real half, TP20, TP23, TP28,
TP30 green on real Redis through a scratch copy only; in-tree they skip because
the frozen availability helper is broken — decisions § execute 01).
`bun test packages/durable-job-runtime`: 54 pass, 5 skip, 0 fail ×6 runs. Guard
`frozen` OK. Learning note `docs/learn/01-durable-queues-and-event-streams.md`.

Verify (worktree 01):

- `bunx turbo run lint --filter='!mobile'` → pass (pipeline-runtime and Bun
  services have no lint script, so lint does not cover this change)
- `bun run format:check` → fail (`Code style issues found in 45 files` — all
  spec-00/docs files already at base; none of spec 01's files listed)
- `bunx turbo run check-types --filter='!mobile'` → pass
- `bun test` → fail (run 1: 187 pass, 5 skip, 5 fail, spec-00 5 s timeouts in
  `declared-dependencies` ×2 and `migrations.integration`; run 2 hung, killed);
  per-file with `--timeout 60000`: 39/39 files pass
- `bunx turbo run build --filter='!mobile'` → pass (6/6; first try clashed with
  an overlapping `next build` of this session)
- `REDIS_URL=… bun test redis-streams.integration.test.ts` → skip in-tree
  (helper bug); scratch copy 4/4 pass on throwaway Redis
- `bash .claude/scripts/repo-checks.sh <wt> 347f6ea` → fail (`env-via-config` in
  frozen test helper `__tests__/redis-availability.ts`)
- `bunx turbo run check-types lint --filter=mobile` → not run (no mobile change)

Next: `/feature-review 001-architecture-revamp 01`.

## 2026-11-28 · review 09

Review `reviews/09-review.md`: 0 blocker, 1 major (F1 untested legacy E2B error
paths → fixed with `sandbox-control-server.legacy-errors.test.ts`), 8 minors
open (F2–F9, list in PR body). Verify: lint pass (Bun services unlinted),
format:check fail (pre-existing 45 files; spec 09 files clean), check-types
pass, `bun test --timeout 60000` pass (203/0 fail/21 skip, Postgres down), build
pass, repo-checks OK, frozen OK. Ready: yes.

## 2026-11-28 · review 12

Review `reviews/12-review.md`. 0 blocker, 3 major (all confirmed), 2 minor.
Fixer fixed F3 (learning note expanded to 156 lines). Still open: F1 (TS2769 in
the frozen service test: re-run `/feature-tdd`, re-snapshot), F2 (spec 10 TP29
expects 501 on preview: fix at the 10+12 merge), F4/F5 minor. Verify: lint pass
· format:check fail (frozen/pre-existing) · check-types fail (F1 only) · bun
test 192/1 (flaky codeGeneration timeout, passes alone) · build pass · TP16 pass
4/4 · repo-checks OK · frozen OK. Manifest TP16 can move to green. **Ready:
no.**

## 2026-11-28 · review 10

Review `reviews/10-review.md`: 2 blockers, 0 majors, 4 minors.

- F2: the events route ignored archived projects (R3). Fixed.
- F3–F5 and F6(a): fixed.
- F1: turns paged with `before` are lost when several share one millisecond, so
  TP29 is red. Open; it needs a spec 10 contract change to a keyset cursor.
- F6(b): open; it is in the frozen spec 00 test.

Verify: lint pass (Bun services not linted) · format:check fail (45 files that
already failed at base) · check-types pass · `bun test` 208 pass / 1 fail (TP29)
· build pass · repo-checks OK · frozen OK · mobile not run.

Ready: no. Next: amend spec 10 R4 and its Contracts to a `(createdAt, id)`
cursor, then `/feature-tdd 001-architecture-revamp 10` for TP29 and
`/feature-execute`.

## 2026-11-28 · review 06

Review `reviews/06-review.md`: 1 blocker (F1 fixed), 3 majors (F2, F4 fixed; F3
downgraded to minor, deferred as spec Q10), 3 minors open. Fixer added
`create-job-processor.review.test.ts` (6 tests, red then green). Frozen guard
OK; repo-checks OK; lint/check-types/build pass; format:check fail (pre-existing
45 files); `bun test` fail only on 5 s timeouts in dependency/migration tests
under load average ~55 (not spec 06). Ready: yes.

## 2026-11-28 · review 03

Review `reviews/03-review.md`. Blocker F1 (same-turn race returned conflict
instead of the winner's revision), majors F2 (storage outage reported as
integrity error) and F3 (TP11 fake vacuous) confirmed and fixed with 11 new
tests; F4, F5 minors fixed; F6, F7 minors open (F7 needs a tests-rule decision).
Guard frozen OK, repo-checks OK, `bun test packages/project-revisions` 74 pass /
2 skip, check-types pass, lint pass (no lint script for revisions), build pass;
format:check and root `bun test` fail as at base (codeGeneration TP20 timeout).
Ready: yes.

## 2026-11-28 · review 05

Review `reviews/05-review.md`: 0 blockers, 2 majors (F1 ledger write unbounded,
F2 site config untested), 3 minors. Fixed F1–F4; F5 (fake-call count in frozen
test) open. New config `LLM_LEDGER_TIMEOUT_MS` (default 2000). Verify: lint,
check-types, build pass; format:check fail (pre-existing 45 files); `bun test`
fail only on spec-00 Postgres migration timeouts (codeGeneration 103/103 pass);
repo checks OK; frozen guard OK. Ready: yes.

## 2026-11-28 · review 14

Review `reviews/14-review.md`: 0 blocker, 3 major (all confirmed, fixed), 7
minor (4 fixed, F8–F10 open: they need edits to frozen tests). Fixer added 5
test files (17 tests, red then green). TP15 now green against local Postgres.
Verify: lint pass, format:check fail (pre-existing, none from spec 14),
check-types pass, `bun test` 198 pass / 2 fail (spec-00 timeouts), build pass,
repo-checks OK, frozen guard OK. Revert `apps/web/next-env.d.ts` before
committing (typegen rewrites it). Ready: yes.

## 2026-11-28 · review 02

Review `reviews/02-review.md`: 2 blockers + 3 majors found, all confirmed, all
fixed (F1 incremental parser now linear via scanner resume state and buffer
trimming; F2/F3 prose tags no longer hide real `<edits>`/`<boltArtifact>`; F4
edits inside `<summary>` ignored; F5 empty create/rewrite skipped with a
problem). 14 new tests in `review-fixes.test.ts`. artifact-xml 113 pass;
check-types, lint, build pass; repo checks OK; frozen OK. format:check fails on
45 base files only; root `bun test` 3 fails + 1 error in db/codeGeneration
suites, all outside spec 02 (they pass per workspace). Ready: yes.

## 2026-11-28 · review 15

Review `reviews/15-review.md`: 0 blockers, 3 majors (F1 fixed, F2 dropped — spec
Q4, F3 merge-order note), 8 minors (5 fixed, 3 left in frozen tests). Owned
tests 52 pass; types, lint, build, repo checks, frozen guard pass. Format check
and root `bun test` fail on files outside spec 15 (pre-existing format;
db/revisions integration timeouts and a hang in codeGeneration
entry-point-stubs). Ready: yes. Merge after spec 01, with/after spec 13.

## 2026-11-28 · review 11

Review `reviews/11-review.md`: 0 blocker, 3 major, 4 minor.

- F1 (a failed `markTurnAsCompleted` after a revert commit escaped as a 500) is
  fixed, with test `project-revert.complete-failure.test.ts`.
- F3 (no test for an unknown tech stack) is fixed, with test
  `project-turn-guards.test.ts`.
- F2 is dropped: the raw-error rethrow is spec-mandated, and the leak is in the
  spec 00 `errorHandler`. Follow-up recorded.
- F4–F7 minors are open.

Verify:

- lint pass (backend not covered)
- format:check fail (pre-existing, no spec 11 files)
- check-types pass
- `bun test --timeout 60000` 186/0 (the default timeout hangs on the migrations
  flake)
- build pass
- repo checks OK
- frozen guard OK

Ready: yes.

## 2026-11-28 · review 07

Review `reviews/07-review.md`. 2 blockers (redelivered turn re-called model
after commit; pipeline assumed one engine outcome per path) and 2 majors (repair
focus paths from tail only; untested fallback log events) confirmed and fixed
with red-then-green tests in new `*-review.test.ts` files; F5 fixed, F6
recorded, F7 open (minor). Verify: lint pass, format:check fail (pre-existing
files only), check-types pass, `bun test` 224/0, build pass, repo checks OK,
frozen guard OK. Ready: yes.

## 2026-11-28 · review 08

Review `reviews/08-review.md`: 4 blockers, 7 majors, 3 minors, all confirmed by
the lead.

- Fixer closed 13 of 14 (F1–F9, F11–F14) and added `*.review.test.ts` tests.
- F10 is open: the frozen TP36 ticker test uses real timers and needs a
  re-snapshot decision.

Verify: lint pass (Bun services not covered) · format:check fail (pre-existing
files only) · check-types pass · `bun test` 242/0 pass · build pass ·
repo-checks OK · frozen OK · mobile and knip not run.

Ready: no (F10).

## 2026-11-28 · review 01

Reviewer: 1 blocker, 6 majors, 3 minors. Lead confirmed F1–F3, F5–F7; dropped F4
(spec E19+R11 mandate the behaviour). Fixer fixed F1, F2, F3, F9 with new tests
(`*.review.test.ts`), plus an injectable `leaseTimers` seam (F7 partial).
Verify: lint pass, format:check fail (pre-existing, none from spec 01),
check-types pass, bun test 198 pass / 5 skip / 0 fail, build pass, repo-checks
fail (F6 only), frozen OK. **Ready: no.** F5/F6/F7 need the frozen test helpers
unfrozen or the repo check amended. Review: `reviews/01-review.md`.

- review 01 pass 2 · 2026-11-28 · user unfroze `__tests__/redis-availability.ts`
  and `fake-redis-command-client.ts` (decisions.md). F5, F6 fixed, F7 partly
  fixed (now minor). Real-Redis tests now run (69/69 pass in the package with
  Redis, 5 skip without). Full verify: lint, types, test (206 pass), build,
  repo-checks OK; format:check fails only on files from before spec 01.
  `tests/01-tests.sha` re-snapshotted for the 2 helpers. **Ready: yes.**
- worktree 16 ·
  /Users/lakshay.goyal/Desktop/Learning/profile/Unlovable-worktrees/001-architecture-revamp-16
  · feat/001-architecture-revamp-16 · base feat/001-architecture-revamp-00 @
  347f6ea (spec 16 Depends: T00) · setup: bun install, root `.env` symlinked;
  smoke check-types 19/19 pass
- tdd 17 · 2026-11-28 · 14 TP rows (TP08–TP14 added from edge-case-finder; spec
  contract comments tightened for blank summary, dedupe of every append, clock
  going backwards, non-finite heartbeat delay), all red on missing
  `project-turn-chat` / `preview-presence` modules · 33 unit tests in 2 files ·
  Q3–Q5 added to spec · `tsc` for web fails only on the 2 missing modules (plus
  implicit-any that follows from them) · manifest `tests/17-manifest.md`,
  snapshot `tests/17-tests.sha`
- tdd 16 · 2026-11-28 · 17 TP rows (TP13–TP17 added from edge-case-finder), 13
  test files incl. 4 helpers, all red (9 files fail at import: spec 16 modules
  missing). Guard OK, snapshot `tests/16-tests.sha`, manifest
  `tests/16-manifest.md`. Open questions Q3–Q5 added to the spec. Next:
  `/feature-execute 001-architecture-revamp 16`.
- execute 17 · 2026-11-28 · rows: 14 green, 0 red, 0 disputed, 0 stalled (33
  unit tests) · new `utils/project-turn-chat.ts`, `utils/preview-presence.ts`,
  `hooks/use-project-edit-turns.ts`, `hooks/use-project-preview-presence.ts`,
  `docs/learn/17-web-edit-and-presence-wiring.md`; `code-playground.tsx` wired
  with `if (projectId)` branches · guard `frozen` OK · repo-checks OK
  - `bunx turbo run check-types lint --filter=web` → pass
  - `bunx turbo run lint --filter='!mobile'` → pass (4/4; Bun services have no
    lint script, not covered)
  - `bun run format:check` → fail (`Code style issues found in 45 files`; all
    pre-existing from spec 00 / feature docs, none in spec 17 files)
  - `bunx turbo run check-types --filter='!mobile'` → pass (19/19)
  - `bun test` → pass (185 pass, 0 fail)
  - `bunx turbo run build --filter='!mobile'` → pass (6/6)
  - mobile checks → not run (no mobile change)
  - manual browser check → not run (needs wave 1 backend merged)
- execute 16 · 2026-11-28 · rows: 17 green, 0 red, 0 disputed, 0 stalled (44
  tests in 9 files; TP05/TP09 ran against Postgres :5434) · deleted
  `codegenOrchestrator/src/queue-router.ts`; new `maintenance/*` in both
  orchestrators; plan `index.ts` split into
  `config/socket-registry/event-subscriber/server.ts`; `@repo/shared-types` dep
  added to both; docs `docs/learn/16-orchestrators-reaper-and-drain.md`,
  CLAUDE.md map, README table · guard `frozen` OK · repo-checks OK
  - `bunx turbo run lint --filter='!mobile'` → pass (4/4; Bun services have no
    lint script, orchestrators not covered)
  - `bun run format:check` → fail (`Code style issues found in 45 files`; all
    pre-existing incl. `.claude/CLAUDE.md`, which was already unformatted at
    base; none of spec 16's code files)
  - `bunx turbo run check-types --filter='!mobile'` → pass (19/19)
  - `bun test` → pass (196 pass, 0 fail)
  - `bunx turbo run build --filter='!mobile'` → pass (6/6)
  - `bunx knip` → report only; flags orchestrator test files as unused (same
    pre-existing config hint as other workspaces)
  - mobile checks → not run (no mobile change)
  - manual legacy-drain / reaper run → not run (spec 01 Redis writers still
    placeholders on this base)
- review 16 · 2026-11-28 · findings 1 blocker / 4 major / 3 minor, all confirmed
  · fixed: F1 (DATABASE_URL + postgres depends_on in compose and core-init
  template), F5 (4 new test files), F6, F8, F3 docs part (README/CLAUDE.md
  reverted) · open: F2 merge gate (01, 06, 11, 13, 15), F3
  `@repo/shared-types`+`zod` deps need maintainer, F4 indexes deferred to 99, F7
  deferred to 99 · verify: lint pass, format:check fail (45 pre-existing),
  check-types pass, bun test 209/0, build pass, repo-checks OK, frozen OK ·
  **Ready: no** (3 majors open pending maintainer/merge gate) ·
  `reviews/16-review.md`
