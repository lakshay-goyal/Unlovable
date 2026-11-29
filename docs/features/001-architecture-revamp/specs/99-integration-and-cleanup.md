# Spec 99 — Integration and cleanup

Feature: 001-architecture-revamp · Task: T99 · Tier: standard · P: P6,P9,P10,P12
· Depends: T00–T17

> **Runs last.** Start this worktree only after spec 00 and every wave-1 spec
> (01–17, 17 optional) are merged to `main`. Unlike wave-1 specs, this spec may
> touch any file: it owns dead-code removal, shared docs, `.claude/CLAUDE.md`,
> READMEs, `docker-compose.yml`, `turbo.json` and the root `package.json`.

## Problem

Wave 1 deliberately left legacy code in place so parallel worktrees kept
compiling (`workflow.md` "Legacy files that become dead code in wave 1"). After
the merge:

- The old codegen path is dead but still in the tree:
  `apps/code-generation-worker/src/features/code-generation/worker.ts:32-123`
  (BLPOP loop), `jobs.ts:50-272`, `repository.ts:26-129`, `events.ts:20-72`,
  `openrouter.ts:33-150`, `artifact-parser.ts:60-141`,
  `sandbox-preview-runner.ts:48-632`, `prompts.ts:12-74`. `errors.ts:26-30`
  (`isUnfixableBuildError`) is still imported by the preview feature from the
  old folder.
- `QueueRouter` (`packages/durable-job-runtime/src/index.ts:156-255`) is no
  longer started by either orchestrator (spec 16), and
  `CodeGenerationEventsService`
  (`apps/backend/src/modules/plans/services/code-generation-events.service.ts:13-84`)
  is replaced by the resumable SSE helper (spec 10/13).
- Stubs and the `NotImplementedYetError` / `NotImplementedError` classes from
  spec 00 should have no remaining callers.
- Docs still describe the old architecture: `.claude/CLAUDE.md` § Map / Known
  risks, `apps/backend/README.md`, `apps/docker/README.md`,
  `apps/docker/env/README.md`; Docker healthchecks still hit liveness `/health`
  (`docker-compose.yml:127`) instead of readiness `/health/ready` (spec 14).
- Nothing proves the whole flow end to end: prompt → revision 1 → preview →
  heartbeat → edit → revision 2 with `patch.diff` → revert → revision 3.

When this task is done: dead code is gone, no stub remains, docs match the code,
the learning notes have an index, and one smoke script plus a manual checklist
prove the feature works against real services.

## Requirements

- **R1** (P12) The repository shall no longer contain
  `apps/code-generation-worker/src/features/code-generation/{worker,jobs,repository,events,openrouter,artifact-parser,sandbox-preview-runner,prompts}.ts`,
  and no source file shall import any of them.
- **R2** (P12) The codeGeneration app shall keep exactly one copy of the
  build-error classification (`isUnfixableBuildError`, `buildErrorText`) in
  `apps/code-generation-worker/src/features/preview/build-error-classification.ts`,
  and `features/codegen/errors.ts` shall be deleted.
- **R3** (P12) The pipeline-runtime package shall no longer export `QueueRouter`
  when no workspace imports it, and the backend shall no longer contain
  `code-generation-events.service.ts` when no file imports it.
- **R4** (P9) No source file under `apps/` or `packages/` shall throw
  `NotImplementedYetError` or `NotImplementedError`, log a
  `*.not_implemented_yet` stage, or construct a placeholder object from a spec
  00 factory stub; the error classes shall be deleted when nothing references
  them.
- **R5** (P6) `docker-compose.yml` shall use `GET /health/ready` for the backend
  healthcheck, and the backend Dockerfile healthcheck (if any) shall do the
  same.
- **R6** (P10) `apps/docker/env/README.md` shall document every environment
  variable read by `apps/code-generation-worker/src/config/service-config.ts`
  and `apps/backend/src/config/env.ts`, with its default and one sentence of
  meaning.
- **R7** (P10) `docs/learn/README.md` shall link every learning note
  `docs/learn/NN-*.md` in number order with a one-line summary each.
- **R8** (P10) `.claude/CLAUDE.md` shall describe the post-revamp architecture:
  Map (new packages, Preview Manager feature, Redis Streams names), Layers
  (workers use durable consumers), Reference examples (durable consumer,
  revision store, preview manager), Shared code (`RedisStreamJobQueue`,
  `JobEventStreamWriter`, `RevisionStore`, fakes under `*/testing`), and Known
  risks with the three fixed risks removed.
- **R9** (P6) When `bun run smoke:revamp` runs with `OPENROUTER_API_KEY`,
  `E2B_API_KEY` and a reachable backend, the smoke script shall sign up a
  throwaway user, create a build-mode project, wait for revision 1 and a ready
  preview, send a heartbeat, apply an edit turn that yields a revision with a
  non-empty `patch.diff`, revert to revision 1, and exit `0`; any failed step
  shall print the step name and exit `1`.
- **R10** (P6) If a smoke prerequisite is missing (API keys, backend not
  reachable), then the smoke script shall print which prerequisite is missing
  and exit `0` without calling any API ("skipped").
- **R11** (P9) After cleanup, `bun run --cwd packages/database db:generate`
  shall report no schema changes (the schema and snapshots agree).

## Decisions

- **Keep `packages/service-integrations/src/storage/s3-artifact-storage.ts` for
  now.** Spec 13's lazy backfill still downloads legacy
  `codegen/{userId}/{codeGenerationId}/artifact.xml` objects for generations
  made before the revamp. Delete it (and the `code_generation.artifact_xml`,
  `files`, `actions` columns, in a separate additive-then-drop change) once
  `SELECT count(*) FROM code_generation WHERE status = 'completed' AND project_id IS NULL`
  is 0 in production. Recorded in `decisions.md`.
- **Keep the legacy queue constants** (`PLAN_REQUEST_QUEUE`,
  `CODEGEN_REQUEST_QUEUE`, `CODEGEN_WORKER_QUEUE`, `CODEGEN_RESTORE_QUEUE` in
  `packages/service-integrations/src/constants/queues.ts:6-13`) because spec
  16's boot-time drain still reads them; remove them one release later together
  with the drain.
- **Keep the control server** (`/sandbox/heartbeat`, `/sandbox/stop`): mobile
  still calls it (`apps/mobile/src/app/preview.tsx:85-121`).
- **Smoke test is a script, not a CI test.** It needs paid OpenRouter and E2B
  calls and takes minutes; CI runs only the cheap guard tests (R1–R4, R6, R7,
  R10). Matches `.claude/CLAUDE.md` § Tests ("E2E … nightly, not on every PR").
- **Sign-up uses Better Auth email/password**, which is enabled
  (`packages/auth/src/server/auth.ts:74-80`): `POST /api/auth/sign-up/email`
  returns the session cookie.
- Guard tests are plain `bun test` files under `scripts/` that read the source
  tree with `node:fs` (no new dependency).

## Contracts

```ts
// scripts/smoke-architecture-revamp.ts (new)
export type SmokePrerequisiteProblem = 'missing_openrouter_api_key' | 'missing_e2b_api_key' | 'backend_unreachable';
export function findMissingSmokePrerequisites(input: {
  environment: Record<string, string | undefined>;
  isBackendReachable: boolean;
}): SmokePrerequisiteProblem[];
export type SmokeStepName =
  | 'sign_up' | 'create_build_project' | 'wait_for_revision_one' | 'ensure_preview' | 'wait_for_preview_ready'
  | 'send_heartbeat' | 'create_edit_turn' | 'wait_for_edit_revision' | 'read_edit_diff' | 'revert_to_revision_one';
export async function runArchitectureRevampSmokeTest(input: { backendUrl: string; log(message: string): void }): Promise<void>;
// throws SmokeStepFailedError(stepName, detail) on the first failing step

// Root package.json script
"smoke:revamp": "bun run scripts/smoke-architecture-revamp.ts"
```

Smoke script steps (each a named function with a timeout constant):

1. `sign_up` — `POST {backend}/api/auth/sign-up/email`
   `{ email: 'smoke+<timestamp>@example.test', password: <random 24 chars>, name: 'Smoke Test' }`;
   keep the `Set-Cookie` header for all later calls.
2. `create_build_project` — `POST /api/plans`
   `{ prompt: 'A one-page landing page for a coffee shop with a hero and a menu section.', techStack: 'reactjs', mode: 'build' }`
   → read `data.codeGeneration.projectId` (spec 13).
3. `wait_for_revision_one` — read `GET /api/projects/:id/events` with `fetch`
   streaming, parse `data:` lines, wait for `turn_completed` (timeout 15 min);
   then `GET /api/projects/:id/revisions` has ≥ 1 revision.
4. `ensure_preview` — `POST /api/projects/:id/preview` → 200 or 202.
5. `wait_for_preview_ready` — poll `GET /api/projects/:id/preview` every 5 s
   until `status === 'ready'` and `previewUrl` set (timeout 8 min);
   `fetch(previewUrl)` answers < 500.
6. `send_heartbeat` — `POST /api/projects/:id/preview/heartbeat` →
   `action === 'none'`.
7. `create_edit_turn` — `POST /api/projects/:id/turns`
   `{ message: 'Change the hero headline to "Fresh coffee every morning".' }`
   → 202.
8. `wait_for_edit_revision` — wait for `turn_completed` of that turn (resume the
   event stream with the last `id:` as `Last-Event-ID`); newest revision has
   `source === 'edit'` and number ≥ 2.
9. `read_edit_diff` — `GET /api/projects/:id/revisions/:revisionId/diff` →
   `patch` contains `Fresh coffee every morning`.
10. `revert_to_revision_one` — `POST /api/projects/:id/revisions/<rev1>/revert`
    → 202; newest revision `source === 'revert'`; its files equal revision 1's
    files.

## Changes

Build order.

1. `apps/code-generation-worker/src/features/preview/build-error-classification.ts`
   (new) — move `buildErrorText` and `isUnfixableBuildError` from
   `features/codegen/errors.ts:11-30` (it imports `buildRepairErrorChars` from
   the old `config.ts`; replace with a local constant
   `BUILD_ERROR_TEXT_MAX_CHARACTERS = 6_000`). Update every importer found with
   `grep -rn "codegen/errors" apps/code-generation-worker/src`.
2. `apps/code-generation-worker/src/features/preview/build-error-classification.test.ts`
   (new).
3. Delete
   `apps/code-generation-worker/src/features/code-generation/{worker,jobs,repository,events,openrouter,artifact-parser,sandbox-preview-runner,prompts,errors}.ts`.
   Before deleting each, `grep -rn "<basename>'" apps packages` must show no
   importer outside the deleted set; if spec 06's `codegen-job-consumer.ts`
   still references `startWorker`, remove that import (spec 06 should already
   have).
4. `apps/code-generation-worker/src/features/code-generation/config.ts` — remove
   values no remaining file reads (check each export with `grep`); keep
   `sandboxControlPort` / `sandboxControlAllowedOrigins` if the control server
   still imports them. If nothing remains, delete the file.
5. `packages/durable-job-runtime/src/index.ts` — remove `QueueRouter` (and
   `RedisJsonEventSubscriber` / `JobEventWebSocketRegistry` only if no
   orchestrator imports them — they are expected to stay, the WebSocket servers
   use them).
6. `apps/backend/src/modules/plans/services/code-generation-events.service.ts` —
   delete if no importer remains (spec 13 moved SSE to the resumable helper).
7. Stub sweep:
   `grep -rn "NotImplementedYetError\|not_implemented_yet\|NotImplementedError" apps packages --include=*.ts`.
   Each hit outside a class definition is a missed wave-1 requirement → fix it
   here only if it is wiring (e.g. a factory still returning a placeholder);
   otherwise stop and report which spec left it. Then delete
   `packages/shared-types/src/not-implemented-yet-error.ts` (and its export in
   `packages/shared-types/src/index.ts`) and `NotImplementedError` in
   `apps/backend/src/errors/api-error.ts` if unreferenced.
8. `scripts/no-stubs-left.test.ts` (new), `scripts/legacy-code-removed.test.ts`
   (new), `scripts/documentation-consistency.test.ts` (new) — guard tests (Test
   plan).
9. `docker-compose.yml` — backend `healthcheck.test` →
   `["CMD", "curl", "-f", "http://localhost:3002/health/ready"]`;
   `apps/docker/backend-api.Dockerfile` — same path if it declares a
   `HEALTHCHECK`.
10. `apps/docker/env/README.md`, `apps/docker/env/.env.*.example` — one row per
    variable (name, default, meaning) for backend and codeGeneration; remove
    variables that no code reads any more (e.g. `E2B_BUILD_TIMEOUT_MS`,
    `CODEGEN_BUILD_REPAIR_ATTEMPTS`, `E2B_INCREMENTAL_SYNC_INTERVAL_MS` if gone
    after step 4).
11. `turbo.json` — `globalEnv`: remove names deleted in step 10, keep everything
    still read.
12. `apps/docker/README.md`, `apps/backend/README.md` — describe the new routes
    (projects, turns, revisions, preview, `/health/ready`), the durable streams,
    and local revision storage (`REVISION_STORAGE_DRIVER=local`,
    `.data/revisions`).
13. `.claude/CLAUDE.md` — R8. Replace outdated lines instead of appending; keep
    within its current size.
14. `docs/learn/README.md` (new) — index of notes 00–17 and 99 in order.
15. `scripts/smoke-architecture-revamp.ts` (new) +
    `scripts/smoke-architecture-revamp.test.ts` (new, tests only
    `findMissingSmokePrerequisites`) +
    `docs/features/001-architecture-revamp/manual-checklist.md` (new).
16. Root `package.json` — add `"smoke:revamp"` script.
17. `docs/features/001-architecture-revamp/decisions.md` — append the
    `s3-artifact-storage.ts` deletion condition and the legacy-queue-constant
    removal plan.
18. `docs/learn/99-the-whole-system-end-to-end.md` (new).

Manual checklist (`manual-checklist.md`), each item with the command to run and
what to observe:

- Kill the codeGeneration process mid-generation (`kill -9`), restart it →
  within `JOB_RECLAIM_IDLE_MS` (2 min) the job is reclaimed and the turn
  completes (or fails with a clear reason after 3 attempts); no turn stays
  `running` beyond the 45-min reaper.
- Close the browser tab with a ready preview → after ~6.5 min
  `preview_session.status = 'paused'` and E2B shows the sandbox paused; reopen →
  heartbeat answers `resume_queued`, preview ready again with the same URL
  within ~15 s.
- Click restore 5 times quickly (old playground without `projectId`) → exactly
  one `preview_session` with status in (`creating`,`ready`), one running sandbox
  in the E2B dashboard.
- Stop Redis → `GET /health/ready` answers 503 naming redis; start Redis → 200;
  workers reconnect without restart.
- `redis-cli XRANGE stream:jobs:codegen:dead - +` after forcing a bad payload →
  entry present, orchestrator `/health` shows the count.
- `NODE_ENV=production` with no secrets → every service exits at boot listing
  variable names only.

## Edge cases

- **E1** A wave-1 spec still imports a legacy file → deletion would break the
  build; step 3's grep catches it, the import is redirected first (R1).
- **E2** A stub was left behind by a wave-1 spec → guard test fails naming the
  file; fixed or reported, never skipped (R4).
- **E3** `db:generate` produces a migration → a wave-1 spec changed the schema
  illegally; stop and report, do not commit the generated file (R11).
- **E4** Smoke run without keys → prints the missing prerequisites and exits 0
  (R10).
- **E5** Smoke edit produces a repair revision after the edit (preview failed) →
  the step looks for the newest `edit` revision, not just the newest revision
  (R9).
- **E6** A learning note is missing (spec 17 skipped) → index lists only notes
  that exist; the guard test checks links ↔ files both ways (R7).

## Test plan

- **TP01** (R1, E1) None of the nine legacy codegen files exist and no `.ts`
  file under `apps/` or `packages/` imports a path ending in one of their names
  · `scripts/legacy-code-removed.test.ts`
- **TP02** (R2) Build-error classification flags `JavaScript heap out of memory`
  and `Sandbox abc not found` as unfixable and a TypeScript error as fixable;
  `buildErrorText` joins message, stderr and stdout and caps the length ·
  `apps/code-generation-worker/src/features/preview/build-error-classification.test.ts`
- **TP03** (R3) `@repo/durable-job-runtime` no longer exports `QueueRouter`, and
  `code-generation-events.service.ts` does not exist ·
  `scripts/legacy-code-removed.test.ts`
- **TP04** (R4, E2) No `.ts` source under `apps/` or `packages/` (excluding
  `*.test.ts`) contains `NotImplementedYetError`, `NotImplementedError(` or
  `not_implemented_yet` · `scripts/no-stubs-left.test.ts`
- **TP05** (R5) `docker-compose.yml` backend healthcheck targets `/health/ready`
  · `scripts/documentation-consistency.test.ts`
- **TP06** (R6) Every `process.env` key named in `service-config.ts` and
  `env.ts` appears in `apps/docker/env/README.md` ·
  `scripts/documentation-consistency.test.ts`
- **TP07** (R7, E6) `docs/learn/README.md` links every `docs/learn/NN-*.md` file
  and every link points to an existing file ·
  `scripts/documentation-consistency.test.ts`
- **TP08** (R8) `.claude/CLAUDE.md` mentions `packages/project-revisions`,
  `packages/generated-artifact-xml`, `stream:jobs:codegen` and no longer lists
  "BLPOP loses jobs on worker crash" as an open risk ·
  `scripts/documentation-consistency.test.ts`
- **TP09** (R10, E4) `findMissingSmokePrerequisites` with no keys and an
  unreachable backend → all three problems; with everything present → empty ·
  `scripts/smoke-architecture-revamp.test.ts`
- **TP10** (R9, E5) Full smoke run against real services → exit 0 and a summary
  of revision numbers (manual / nightly, needs keys) ·
  `scripts/smoke-architecture-revamp.ts`
- **TP11** (R11, E3) Running `db:generate` in a temp copy reports no changes
  (skips when `drizzle-kit` cannot run offline) ·
  `scripts/documentation-consistency.test.ts`

## Out of scope

- Dropping legacy columns (`code_generation.artifact_xml`, `files`, `actions`)
  and `s3-artifact-storage.ts` — after backfill completes (see Decisions).
- Retiring orchestrator WebSockets, moving mobile to SSE — later feature.
- Design engine, MCP fan-out, web crawling, embeddings-based context,
  OpenTelemetry — later features (seams exist: `ContextSourceProvider`,
  `llm_call`, `project.design_system_key`).
- Production deploy, `terraform apply`, prod E2B template builds, ECR pushes —
  never by an agent (`.claude/CLAUDE.md` § Definition of done).

## Open questions

- **Q1** Should the smoke script also run in GitHub Actions nightly? — default:
  no for now; document the command; add a scheduled workflow once secrets for a
  test OpenRouter/E2B account exist — blocks: nothing.
- **Q2** If spec 17 was skipped, should the web playground still call the
  control-server heartbeat? — default: yes; it keeps working through spec 09's
  legacy heartbeat path — blocks: nothing.

## Verification

```
bun install --frozen-lockfile
bun test scripts
bunx turbo run lint --filter='!mobile' && bun run format:check && bunx turbo run check-types --filter='!mobile' && bun test && bunx turbo run build --filter='!mobile'
bunx turbo run check-types lint --filter=mobile
docker compose up -d postgres redis && bun run --cwd packages/database db:migrate && bun run --cwd packages/database db:generate
bunx knip
bash .claude/scripts/repo-checks.sh .claude/worktrees/001-architecture-revamp-99 <base-sha>
bun run dev:local   # in another terminal
bun run smoke:revamp
```

Report each as pass / fail (first error) / not run (why); Bun services have no
lint script, so lint does not cover them; `knip` is report-only — list its
findings for the new packages.

## How to write the code (beginner-friendly rules for this spec)

Follow `../coding-style.md`, and write it so a first-year student building their
first project can read it top to bottom. For this spec in particular:

- Deletions first, one file at a time, each preceded by the `grep` that proves
  nothing imports it; write the grep commands into the PR body.
- The smoke script is a straight list of numbered steps; each step is one
  `async function stepCreateEditTurn(...)` with a named timeout constant and a
  clear failure message
  (`'Step create_edit_turn failed: the backend answered 409 …'`).
- Guard tests read files with `readFileSync` and use plain `includes` / simple
  loops — no glob libraries, no clever regular expressions.
- Docs replace old text rather than piling new paragraphs on top.

## Learning note

Write `docs/learn/99-the-whole-system-end-to-end.md`: one picture of every
service and stream after the revamp, then follow a single user action ("make the
hero darker") through every component in order — HTTP → turn row →
`stream:jobs:codegen` → edit worker → revision store → `stream:jobs:preview` →
preview manager → E2B → project event stream → SSE → browser — linking the
learning note that explains each hop. Include the manual checklist as
"experiments you can run to see fault tolerance work".
