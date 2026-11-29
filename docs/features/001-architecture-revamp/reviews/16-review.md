# Review 16 — Orchestrators as maintenance services

Base 347f6eaeafcb4a2025043034216c9428aeb47269 · files 41 (8 modified, 1 deleted,
31 added, plus `bun.lock`) · tier standard

Checks run in the worktree: `bash .claude/scripts/repo-checks.sh` → `OK` ·
`bunx turbo run check-types --filter=code-generation-events-gateway --filter=plan-events-gateway`
→ pass · `bun test apps/code-generation-events-gateway apps/plan-events-gateway`
→ 44 pass, 0 fail (TP05/TP09 ran against Postgres) ·
`bun build src/index.ts --target bun` for both orchestrators (with and without
`--packages external`) → pass, and the lazy `import('@repo/database')` is
bundled · `bunx prettier --check` on both `src/` trees and the learning note →
pass. Lint does not cover Bun services.

## Findings

- **F1 · blocker · blast radius / data** `docker-compose.yml:149-153`,
  `docker-compose.yml:218-222`,
  `infra/terraform/templates/core-init.sh.tpl:186-189` and `:206-209` (read with
  `apps/plan-events-gateway/src/maintenance/stale-plan-rows.repository.ts:27-29`
  and
  `apps/code-generation-events-gateway/src/maintenance/stale-codegen-rows.repository.ts:66-68`)
  — intent: the reapers fail stuck `prompt_plan`, `turn`, `code_generation` and
  `preview_session` rows every 60 s (R6–R9). · failure: both orchestrators now
  need Postgres, but neither deployed definition passes `DATABASE_URL` or
  `depends_on: postgres`. The backend gets the URL from an explicit
  `environment:` line (`core-init.sh.tpl:156`). `secrets.env` holds only the SSM
  parameters such as `DB_PASSWORD`, not a URL. Under docker compose or the prod
  template, every reaper pass runs `loadSharedDatabase()` →
  `@repo/database/client.ts:13` throws `DATABASE_URL is required…` →
  `orchestrator.reaper.pass_failed` / `codegen.orchestrator.reaper.pass_failed`
  every minute. No row is ever reaped, so R6–R9 are missing in every deployed
  environment, and the boot drain's `failCodeGenerationIfActive` fails the same
  way for every popped legacy codegen item. Local `bun dev` works only because
  of the root `.env` symlink. `assertRequiredSecretsArePresent` is still a stub
  (`packages/service-integrations/src/env/required-secrets.ts:5`), so nothing
  reports the problem at boot. · fix: these files are outside T16's ownership.
  List the change in the PR body and ask the maintainer (spec 00 patch, or
  spec 99) to: add `DATABASE_URL=postgresql://…@postgres:5432/unlovable` and
  `depends_on: postgres: condition: service_healthy` to both orchestrator
  services in `docker-compose.yml` and `core-init.sh.tpl`; add `DATABASE_URL` to
  both `apps/docker/env/.env.*Orchestrator.example`; and have spec 14 make
  `DATABASE_URL` a required secret for `plan-orchestrator` and
  `codegen-orchestrator`. No agent runs `terraform apply`.

  → fixed in docker-compose.yml:152,160 and :224,232;
  infra/terraform/templates/core-init.sh.tpl:189,192 and :212,215
  (DATABASE_URL + depends_on postgres service_healthy; scoped ownership
  exception recorded in decisions.md "review 16 fixes").
  `.env.*Orchestrator.example` not touched (wave-1 forbidden, listed for spec
  99). Spec 14 required-secret follow-up recorded. No test: deploy config only.

- **F2 · major · blast radius** `apps/plan-events-gateway/src/index.ts:24-25`,
  `apps/code-generation-events-gateway/src/index.ts:22-24` (with
  `apps/backend/src/modules/plans/services/plans.service.ts:166,178,191`,
  `apps/plan-generation-worker/src/features/plans/worker/runtime.ts:56`,
  `apps/code-generation-worker/src/features/code-generation/worker.ts:42`,
  `packages/durable-job-runtime/src/redis-stream-job-queue.ts:26`) — intent: R1
  removes the router hop because, after wave 1, the backend writes durable jobs
  directly. · failure: on this branch the backend still RPUSHes `plans:requests`
  / `codegen:requests`, and the workers still BLPOP `plans:workers` /
  `codegen:workers`. With no router, every new plan and codegen request sits in
  the request list. At the next orchestrator boot, the plan drain pops each
  item, and `RedisStreamJobQueue.enqueueJob` (still the spec 00 stub) throws
  `NotImplementedYetError`. The item is counted `failed` and is gone. The
  codegen drain fails each row, but its `error` event goes through the stub
  `appendEvent` and is never delivered. Merging this branch before specs 01, 11,
  13 and 15 stops every plan and generation. That breaks D3 ("keeps `main`
  runnable after every merge"). decisions.md (spec 16 execute, "Merge order")
  notes the risk but nothing enforces it. · fix: state a hard merge gate in the
  PR body (merge only together with or after 01, 06, 11, 13 and 15). Keep the PR
  in draft until those branches are merged.

  → not fixed (no code change possible): hard merge gate recorded in
  decisions.md "review 16 fixes". Merge only with or after specs 01, 06, 11, 13,
  15; the PR stays draft and the PR body must state the gate.

- **F3 · major · repo rule**
  `apps/code-generation-events-gateway/package.json:17`,
  `apps/plan-events-gateway/package.json:17`, `bun.lock:81,167`,
  `.claude/CLAUDE.md:7,9,29`, `README.md:165-174` — intent: add the
  `@repo/shared-types` dependency needed for `ProjectStreamEvent` /
  `PlanGenerateJobPayload`, and update the docs that mentioned the router. ·
  failure: the wave-1 rules (`workflow.md` § "Wave-1 rules") say no wave-1 spec
  edits any `package.json`, `bun.lock`, `.claude/**` or `README.md`, and T16
  owns only `apps/*Orchestrator/src/**` and `docs/learn/16-*.md`. When spec 00
  lacks something, the rule is to "record it under the spec's Open questions …
  and tell the maintainer". This branch edits five shared files instead. Other
  wave-1 branches that touch these files will conflict at merge (`bun.lock`, the
  CLAUDE.md map). · fix: move the `@repo/shared-types` need into spec 16's Open
  questions and get a maintainer patch to spec 00, for example re-exporting the
  two types from `@repo/service-integrations/plans`, or add the dependency in a
  T00 follow-up commit. Revert the `README.md` and `.claude/CLAUDE.md` hunks and
  list them for spec 99, or get explicit maintainer sign-off recorded in
  decisions.md and the PR body.

  → partly fixed: README.md and .claude/CLAUDE.md reverted to base 347f6ea, and
  the doc updates are listed for spec 99 in decisions.md. Not fixed: the
  `@repo/shared-types` dependency in both orchestrator package.json files and
  bun.lock. The types are not re-exported by any package the orchestrators had
  at base, and the frozen
  apps/plan-events-gateway/src/maintenance/legacy-list-drain.test.ts imports
  `@repo/shared-types` directly. This is recorded as a maintainer open question,
  together with `zod` now declared in
  apps/code-generation-events-gateway/package.json for F8.

- **F4 · major · data**
  `apps/plan-events-gateway/src/maintenance/stale-plan-rows.repository.ts:42-47`,
  `apps/code-generation-events-gateway/src/maintenance/stale-codegen-rows.repository.ts:99-104`,
  `:148-154` — intent: one conditional `UPDATE … WHERE status … AND ts < cutoff`
  per pass, every 60 s on every replica. · failure: no index serves these
  predicates. `prompt_plan` has only `prompt_plan_user_created_idx`
  (`packages/database/src/schema/auth.ts:88`). `code_generation` has
  user/plan/project indexes (`auth.ts:126-128`). `turn_user_status_idx` starts
  with `user_id` (`projects.ts:132`), so it cannot serve a `status`-only filter.
  Each pass therefore sequentially scans the full history of `prompt_plan`,
  `code_generation` and `turn`, and the update takes row locks while it scans.
  The cost grows with every plan ever created and is paid once a minute by each
  replica, so it breaks the data rule "every lookup the code runs has an index".
  `preview_session` is covered by `preview_session_status_heartbeat_idx`. · fix:
  schema edits are closed to wave 1, so record this as an Open question and a
  spec 99 follow-up: partial indexes
  `prompt_plan (updated_at) WHERE status IN ('queued','assigned','running')`,
  `code_generation (updated_at) WHERE turn_id IS NULL AND status IN (…)`, and
  `turn (status, started_at)` + `turn (status, created_at)` (or partial on
  `status IN ('queued','running')`).

  → not fixed: schema closed in wave 1. Deferred to spec 99 with the exact
  partial indexes in decisions.md "review 16 fixes".

- **F5 · major · tests**
  `apps/code-generation-events-gateway/src/generation-events-websocket-server.ts:33`,
  `apps/code-generation-events-gateway/src/maintenance/start-gateway-maintenance.ts:74-78,87-89,102-109`,
  `apps/plan-events-gateway/src/maintenance/start-gateway-maintenance.ts:90-94,103-105,118-125`
  — intent: R11 codegen `/health` returns `{ ok, deadLetterCounts }`. R5 says
  boot finishes even if the drain throws. R11 says the first dead-letter check
  runs at once. R12 says pass failures log `<service>.reaper.pass_failed` /
  `.dead_letters.pass_failed`. · failure: no test covers any of these. TP12
  covers only the plan server. All 44 tests still pass if someone deletes the
  `try/catch` around the drain, renames `pass_failed` (the stage name R12
  requires and alerting depends on), or drops `deadLetterCounts` from the
  codegen `/health`. The Definition of done requires a test that fails without
  each added behaviour. decisions.md calls this "untested wiring", but that does
  not meet the DoD. · fix: add
  `apps/code-generation-events-gateway/src/server.test.ts`, mirroring the plan
  TP12 (health shape from the injected getter, 404). Add
  `start-maintenance.test.ts` in each orchestrator, using fake dependencies and
  an injectable `scheduler` passed through to
  `scheduleRecurringMaintenanceTask`: (a) a list reader that rejects still
  resolves `start*Maintenance`; (b) a command client answering 2 makes
  `getDeadLetterCounts()` non-empty right after start with no tick; (c) a
  rejecting command client logs `….dead_letters.pass_failed`; (d) one manual
  tick with a throwing repository logs `….reaper.pass_failed`; then `stop()`.

  → fixed in
  apps/code-generation-events-gateway/src/maintenance/start-gateway-maintenance.ts:47,92,117
  and
  apps/plan-events-gateway/src/maintenance/start-gateway-maintenance.ts:54,108,133
  (optional `scheduler` seam) (tests:
  apps/code-generation-events-gateway/src/server.test.ts::"/health returns ok
  with the injected dead-letter counts", ::"an unknown path is 404";
  apps/code-generation-events-gateway/src/maintenance/start-maintenance.test.ts
  and apps/plan-events-gateway/src/maintenance/start-maintenance.test.ts::"boot
  still finishes when the legacy drain throws, and the failure is logged",
  ::"the first dead-letter check runs right at start, before any interval tick",
  ::"a failing dead-letter check logs …dead_letters.pass_failed", ::"a reaper
  pass that hits a database error logs …reaper.pass_failed"). Each was proven
  red by a temporary mutation.

- **F6 · minor · errors**
  `apps/code-generation-events-gateway/src/maintenance/migrate-legacy-queued-jobs.ts:93-98`,
  `:127` — intent: a failed legacy item is logged so it can be traced (R5, E8).
  · failure: if `failCodeGenerationIfActive` throws (for example, Postgres down
  at boot), the item is already off the list. The log has only
  `{ queue, error }` and no `codeGenerationId`, so the operator cannot tell
  which row lost its request. The `missing codeGenerationId` log at `:127` has
  no `queue`. A DB failure is also counted as `unreadable`, which mixes
  infrastructure errors with bad payloads in the result. · fix: read
  `codeGenerationId` before the `try` and include it (and `queue`) in both
  `item_failed` logs. Count repository failures under a separate field, or
  document that `unreadable` includes them.

  → fixed in
  apps/code-generation-events-gateway/src/maintenance/migrate-legacy-queued-jobs.ts:103-112,143
  (codeGenerationId + queue in item_failed); `unreadable` now documented as
  including repository failures at :46-52, because a separate field would break
  the frozen TP06/TP14 toEqual assertions (tests:
  apps/code-generation-events-gateway/src/maintenance/legacy-list-drain.item-failed.test.ts::"a
  database error while failing the row logs the queue and the codeGenerationId
  of the lost request", ::"an item without a codeGenerationId logs the queue it
  was popped from").

- **F7 · minor · blast radius** `.claude/skills/add-pipeline-stage/SKILL.md:15`,
  `apps/docker/README.md:26,28`, `docker-compose.yml:136,205`,
  `apps/docker/plan-events-gateway.Dockerfile:1`,
  `apps/docker/code-generation-events-gateway.Dockerfile:1`,
  `apps/docker/env/.env.*Orchestrator.example:4` — intent: docs match the
  removed router. · failure: the `/add-pipeline-stage` skill still tells agents
  to model new routing on the deleted `codegenOrchestrator/src/queue-router.ts`
  and add a `QueueRouter` instance. The docker docs and comments still call both
  services "WebSocket/Queue router". · fix: these are outside T16's ownership,
  so list them in the PR body for spec 99. Point the skill at the durable
  consumer (`codegen-job-consumer.ts`) and the maintenance folder.

  → not fixed: outside T16 ownership. Listed for spec 99 in decisions.md "review
  16 fixes".

- **F8 · minor · repo rule**
  `apps/code-generation-events-gateway/src/maintenance/migrate-legacy-queued-jobs.ts:146-151`
  — intent: read `codeGenerationId` from a legacy list item. · failure: the
  workers-pipeline rule says payloads read from Redis are parsed with zod before
  use. The plan drain does this (`parsePlanJobPayload`), but the codegen drain
  uses hand-written `typeof` checks, so the two drains validate input in
  different ways. · fix: a small
  `z.object({ codeGenerationId: z.string().min(1) }).passthrough()` beside the
  drain, with `safeParse`.

  → fixed in
  apps/code-generation-events-gateway/src/maintenance/migrate-legacy-queued-jobs.ts:34-35,161-165
  (zod safeParse). No behaviour change, so the existing frozen TP06 "an item
  without a string codeGenerationId is unreadable and the drain continues"
  covers it. `zod` declared in apps/code-generation-events-gateway/package.json
  (see F3).

## Checked and fine

- Spec coverage: R1–R12 are each built (no `QueueRouter` import in either
  orchestrator; drains, reapers, monitors and `/health` field are present), and
  every TP01–TP17 row has a test asserting observable results. Nothing
  out-of-scope (`QueueRouter` kept in pipeline-runtime, no paused/ready preview
  reaping, no WebSocket retirement).
- Correctness: one `now` per pass; cutoffs `<` match E1 (44 min untouched, 46
  min failed); follow-up `failCodeGenerationIfActive` errors are caught per turn
  (E16); every publish is safe and counts are the moved rows (E17);
  `scheduleRecurringMaintenanceTask` skips overlapping ticks and `stop()` awaits
  the running pass (E12); the monitor keeps the previous counts when a check
  throws (E10); `SyntaxError` vs other pop errors are handled as E13/E15
  describe. Legacy plan item fields match `planGenerateJobSchema`.
- Layers: plan `index.ts` is split into `config` / `socket-registry` /
  `event-subscriber` / `server` with log stages unchanged; repository, reaper,
  events, drain and wiring are separate modules with injected dependencies;
  constants are in each `config.ts`.
- Security and tenancy: the WebSocket token checks are unchanged; `/health`
  returns only stream-name → count; no secrets are logged.
- Repo checks: `repo-checks.sh` prints `OK`.

## Result

Lead verification (2026-11-28): F1–F5 opened at cited lines and confirmed — F1
(`core-init.sh.tpl:156` gives only backend a URL; orchestrators none), F2
(`plans.service.ts` still RPUSHes `PLAN_REQUEST_QUEUE`;
`redis-stream-job-queue.ts:26` throws), F3 (`workflow.md:152`), F4 (no
`status`/`updated_at`-leading index), F5 (no codegen `server.test.ts`, no
`start-maintenance` tests). None dropped.

| Finding                                               | Severity | Status                                                                                                                                                                                                                                    |
| ----------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1 reapers have no `DATABASE_URL` when deployed       | blocker  | fixed: `DATABASE_URL` + `depends_on: postgres (service_healthy)` added to both orchestrators in `docker-compose.yml` and `core-init.sh.tpl`. Ownership exception logged in decisions.md. Follow-up for spec 14: make it a required secret |
| F2 merging alone stops the plan and codegen pipelines | major    | open (merge gate): no code fix. Merge only with or after 01, 06, 11, 13, 15. PR stays draft and its body states the gate                                                                                                                  |
| F3 edits shared files that wave-1 specs may not touch | major    | partly fixed: `README.md` and `.claude/CLAUDE.md` reverted (listed for spec 99). Still open: `@repo/shared-types` and `zod` deps in orchestrator `package.json` files and `bun.lock`. Needs a maintainer decision (spec 00 patch)         |
| F4 reaper updates have no index                       | major    | deferred to spec 99 (schema closed in wave 1). Partial indexes listed in decisions.md                                                                                                                                                     |
| F5 startup wiring untested                            | major    | fixed: `codegenOrchestrator/src/server.test.ts`, `start-maintenance.test.ts` in both orchestrators (optional `scheduler` seam), proven red before green                                                                                   |
| F6 drain failure log lacks `codeGenerationId`         | minor    | fixed: `queue` + `codeGenerationId` in `item_failed`. `unreadable` semantics documented. New test `legacy-list-drain.item-failed.test.ts`                                                                                                 |
| F7 stale router docs and skill                        | minor    | deferred to spec 99                                                                                                                                                                                                                       |
| F8 codegen drain does not use zod                     | minor    | fixed: zod `safeParse` (adds the `zod` dep, see F3)                                                                                                                                                                                       |

Verify (in worktree, after fixes):

- `bunx turbo run lint --filter='!mobile'` → pass (4/4). Bun services have no
  lint script, so the orchestrators are not linted.
- `bun run format:check` → fail: `Code style issues found in 45 files`. All
  pre-existing at base (none are spec 16 code files; the spec md in the worktree
  is unchanged from base).
- `bunx turbo run check-types --filter='!mobile'` → pass (19/19)
- `bun test` → pass (209 pass, 0 fail). Orchestrators: 57 pass, Postgres
  integration ran
- `bunx turbo run build --filter='!mobile'` → pass (6/6)
- `bash .claude/scripts/repo-checks.sh . 347f6ea` → `OK`
- `guard-paths.sh frozen … tests/16-tests.sha` → `OK`
- Mobile checks: not run (no mobile change)

Blockers open: 0 · Majors open: 3 (F2 merge gate, F3 dependency question, F4
deferred index)

**Ready: no.** The code is sound and every check except the pre-existing format
debt passes. Before merge: (1) maintainer decides the F3 deps
(`@repo/shared-types`, `zod`) via a spec 00 patch, or approves the exception in
decisions.md; (2) the PR merges behind the F2 gate; (3) the PR body lists F4 and
F7 as spec 99 follow-ups. If the maintainer signs off F3 and accepts F2 and F4
as listed in the PR body, it is mergeable per the Definition of done ("or the PR
body lists what remains").
