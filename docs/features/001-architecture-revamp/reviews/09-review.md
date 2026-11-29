# Review 09 — Preview presence, keep-alive and idle sweeper

Base 347f6ea · files 13 (2 modified, 11 added) · tier deep

Checks run:
`bun test apps/code-generation-worker/src/features/preview-presence apps/code-generation-worker/src/features/code-generation/sandbox-control-server.test.ts`:
pass (36 pass, 0 fail; the Postgres integration suite skipped because Postgres
was not reachable, so TP23 was **not run** here).
`bunx turbo run check-types --filter=code-generation-worker`: pass.
`bash .claude/scripts/repo-checks.sh <wt> 347f6ea`: `OK`. Lint: not run (Bun
services have no lint script).

## Findings

- **F1 · major · tests**
  `apps/code-generation-worker/src/features/code-generation/sandbox-control-server.ts:301-316`,
  `:426-435` intent: the rewritten legacy paths keep today's error handling.
  When E2B fails with anything other than `SandboxNotFoundError`, the code
  writes the row `failed` with the error message and rethrows, which gives
  a 500. failure: no test reaches either branch. `FakeLegacySandboxClient`
  (`sandbox-control-server.test.ts:37-53`) only throws `SandboxNotFoundError`.
  If a later edit dropped the `failed` write or swallowed the rethrow, every
  test would still pass. This rewrite moved both paths onto a new seam,
  `legacySandboxClient`, so these are exactly the regressions that could happen.
  fix: add two tests in which the legacy client throws
  `new Error('E2B request timed out')`. Heartbeat: the handler rejects, the row
  ends `sandboxStatus: 'failed'`, and `sandboxErrorMessage` is the message.
  Stop: the same assertions, and the row is not `stopped`. → fixed in
  apps/code-generation-worker/src/features/code-generation/sandbox-control-server.legacy-errors.test.ts:1
  (tests only, no production change; test:
  apps/code-generation-worker/src/features/code-generation/sandbox-control-server.legacy-errors.test.ts::"a
  legacy heartbeat whose E2B call fails marks the row failed and rejects so the
  server answers 500", ::"a legacy stop whose E2B kill fails marks the row
  failed, not stopped, and rejects so the server answers 500"). Green on current
  code. Mutation check: dropping the heartbeat rethrow or the stop `failed`
  write turns each test red; production file restored to the same sha. The 500
  mapping itself lives in the unexported `Bun.serve` fetch closure in
  `startSandboxControlServer` (production deps only), so the tests assert the
  rejection that feeds it, not the HTTP 500.

- **F2 · minor · correctness**
  `apps/code-generation-worker/src/features/preview-presence/preview-keepalive-sweeper.ts:95-97`
  intent: kill a session that has been paused for more than 24 h. failure: the
  decision is based on the listing taken at sweep start (`:46-48`), but the kill
  runs later in the same sequential sweep. Up to 500 E2B calls can come first,
  which takes minutes. Example: a session was paused 25 h ago. The user returns
  at sweep start + 30 s, and the heartbeat enqueues `heartbeat_resume`. Spec 08
  resumes the sandbox and sets the session `ready`. The sweep then reaches the
  row, calls `killSandbox` on the sandbox that was just resumed, and
  `markPreviewSessionStopped` succeeds because `ready` is an active status. The
  returning user sees `stopped`, and the preview is rebuilt from HEAD instead of
  resuming. Spec Q5 accepts this race only for the pause path, not for the kill
  path. fix: before killing, re-check that the session is still paused. Use a
  repository method conditional on `status = 'paused'` (for example
  `markPausedSessionStopped`) and kill only when it moved a row. Alternatively,
  call `getSandboxState` first and skip the kill when it returns `running`.
  Either way, raise it as a spec question if the contract must stay fixed.

- **F3 · minor · correctness**
  `apps/code-generation-worker/src/features/code-generation/sandbox-control-server.ts:364-368`
  vs `:396-410` intent: a project stop marks the legacy row stopped and
  announces the legacy `sandbox_status stopped`. failure: the DB write goes to
  `record.id`, the generation named in the token, but the event goes to
  `findLatestCodeGenerationForProject`. Example: project P has an older `cg-1`
  and the latest `cg-2`, and mobile is showing `cg-1` when it sends the stop.
  `cg-1.sandbox_status` becomes `stopped`, but the `stopped` event lands on
  `cg-2`'s stream. The client on `cg-1` never receives it, and `cg-2`'s row
  still says `ready` while its stream says `stopped`. The code follows the spec
  text, so this is a spec-level inconsistency. fix: publish the legacy event for
  `record` (`record.id`, `record.planId`, `record.jobId`), the same row that was
  written. Or write both rows. Record the choice in decisions.md.

- **F4 · minor · correctness**
  `apps/code-generation-worker/src/features/code-generation/sandbox-control-server.ts:402`
  intent: build a legacy `sandbox_status` event. failure: when the latest code
  generation has `jobId = null`, the event is sent with `jobId: ''`. The
  codegenOrchestrator routes events to sockets by `event.jobId`
  (`packages/durable-job-runtime/src/index.ts:81`,
  `socketsByJobId.get(event.jobId)`), so no WebSocket client receives it. Only
  the durable stream keyed by `codeGenerationId` gets it. fix: skip the legacy
  publish when there is no `jobId` (and log it), or use the `record`'s `jobId`
  as in F3. Do not send an empty-string id.

- **F5 · minor · correctness**
  `apps/code-generation-worker/src/features/code-generation/sandbox-control-server.ts:292-296`,
  `apps/code-generation-worker/src/features/preview-presence/presence-constants.ts:10`
  intent: R10 says legacy rows "behave as today". failure: today the legacy
  heartbeat uses `sandboxHeartbeatTimeoutMs`, which reads
  `E2B_SANDBOX_HEARTBEAT_TIMEOUT_MS` (`features/codegen/config.ts:24-26`). The
  rewrite hard-codes `180_000`. A deployment that sets that env var now silently
  gets 180 s. `sandboxHeartbeatTimeoutMs` has no importers left (dead export,
  which knip will flag). fix: either pass `sandboxHeartbeatTimeoutMs` (it
  defaults to the same value) or delete the config export and the env var
  together, and note the change in the PR.

- **F6 · minor · repo rule (timeouts from config)**
  `apps/code-generation-worker/src/features/code-generation/sandbox-control-server.ts:43`
  intent: give every sandbox call a request timeout. failure:
  `LEGACY_SANDBOX_REQUEST_TIMEOUT_MS = 30_000` is a literal in feature code.
  `workers-pipeline.md` requires sandbox timeouts to come from config. The
  literal matches today's code and the spec text, so behaviour is unchanged, but
  the rule is not met. fix: read it from `features/codegen/config.ts` (for
  example a new `sandboxControlRequestTimeoutMs` defaulting to 30 000), or
  record the exception in the spec.

- **F7 · minor · docs**
  `apps/web/features/landing/api-reference/openapi.ts:574-590` intent: keep the
  public API reference in step with the endpoint (CLAUDE.md § Definition of
  done, "Docs the change touches"). failure: the reference still says the
  heartbeat "Extends the E2B sandbox timeout" and that a 200 means "Sandbox
  timeout extended". For project rows the heartbeat now only records presence,
  and the response gains
  `status: 'creating' | 'ready' | 'paused' | 'resuming' | 'none'`. fix: under D2
  file ownership this file is outside spec 09. List it in the PR body as
  remaining docs debt, or hand it to the spec that owns `apps/web`.

- **F8 · minor · layers / one way**
  `apps/code-generation-worker/src/features/preview-presence/presence-session-repository.ts:88-92`
  intent: a repository with a constructor-injected `db`. The contract says
  `constructor(database = db)`. failure: the class instead takes an optional DB
  and lazily runs `await import('@repo/database')` on every call. That pattern
  differs from every other repository in the repo. It also forces the
  `await (await this.getDatabase())` wrapping in every method (`:95-97`,
  `:123-125`, …). The unit tests still set a placeholder `DATABASE_URL` before
  import (`sandbox-control-server.test.ts:28`,
  `preview-keepalive-loop.test.ts:5`), so the indirection does not remove the
  need it was added for. fix: follow the contract,
  `constructor(private readonly database: Database = db)` with a static import,
  or resolve the DB once into a field. Keep the test placeholder as it is.

- **F9 · minor · logging contract**
  `apps/code-generation-worker/src/features/preview-presence/preview-keepalive-loop.ts:65`
  intent: log a sweep that rejects as a whole (for example when
  `listSessionsWithSandbox` fails). failure: the stage
  `codegen.presence.sweep.failed` is not in the spec's list of log stages.
  Dashboards and alerts built from the spec will miss Postgres outages that
  abort every sweep. fix: add the stage to the spec's log-stage list, which is
  the cheapest option, or log one of the stages the spec already names.

## Checked and fine

- Spec coverage: every requirement R1–R13 is built. TP01–TP27 each have a test
  that asserts behaviour, and TP23 exists but was not run here. Nothing out of
  scope was built: the sweep never resumes, and there is no backend heartbeat
  endpoint.
- Errors and validation: R13 catches only the enqueue and reports `none` rather
  than `resuming` on failure. Every swallowed error is logged with a reason. No
  raw driver errors reach responses beyond today's 500 catch-all, which is
  unchanged.
- Security and tenancy: both routes still verify the token and match the row
  (user, plan, job). The project and session are reached only through the
  verified row. Nothing secret is logged.
- Data: no schema or migration changes. The conditional updates match the spec's
  SQL table. The lookups are covered by
  `preview_session_one_active_per_project_idx` and
  `code_generation_project_idx`.
- Blast radius: `startSandboxControlServer` and the start/stop loop exports keep
  their signatures (`apps/code-generation-worker/src/index.ts`). The web and
  mobile heartbeat clients do not parse the response body, so the new `status`
  field breaks nothing.
- Repo checks: `.claude/scripts/repo-checks.sh` printed `OK`.

## Lead verification

- F1 (major) · **confirmed** — `sandbox-control-server.ts:301-316` (legacy
  heartbeat) and `:426-435` (legacy stop) mark the row `failed` and rethrow on a
  non-`SandboxNotFoundError`; the test fake `legacySandboxClient` only throws
  `SandboxNotFoundError`, and TP27's generic error targets the project
  `sandboxGateway`, so neither branch runs under test. Fix: tests only (both
  branches), no spec change.
- F2–F9 (minor) · stay as written; not in fixer scope.

## Result

Findings: blocker 0 · major 1 (F1 confirmed → fixed, tests only) · minor 8
(F2–F9 open, as written).

F1 fix: new
`apps/code-generation-worker/src/features/code-generation/sandbox-control-server.legacy-errors.test.ts`
(2 tests: legacy heartbeat / legacy stop with non-not-found E2B error → row
`failed` + message, handler rejects). Green on first run (behaviour already
correct); fixer proved guard by breaking each branch → red, then restored
(production sha unchanged). HTTP 500 mapping itself not asserted: it lives in
unexported `startSandboxControlServer`.

Verify (worktree 09):

- `bunx turbo run lint --filter='!mobile'` → pass (Bun services have no lint
  script; codeGeneration not linted)
- `bun run format:check` → fail (45 files, all pre-existing on base 347f6ea;
  `prettier --check` on every spec 09 file → pass)
- `bunx turbo run check-types --filter='!mobile'` → pass
- `bun test --timeout 60000` → pass (203 tests, 0 fail, 21 skip —
  Postgres-backed tests incl. TP23 skipped, Postgres not up this run; TP23
  passed against local Postgres during execute)
- `bunx turbo run build --filter='!mobile'` → pass
- `repo-checks.sh <wt> 347f6ea` → OK
- `guard-paths.sh frozen` → OK
- mobile checks → not run (no mobile changes); `bunx knip` → not run (report
  only)

PR body should list: F2 (24 h kill uses sweep-start snapshot; resume race),
F3/F4 (stop event to latest codegen / empty jobId → no WS delivery), F5/F6
(heartbeat + request timeouts hard-coded, `E2B_SANDBOX_HEARTBEAT_TIMEOUT_MS`
ignored), F7 (`apps/web/.../openapi.ts` heartbeat docs stale), F8 (lazy db in
repository), F9 (unlisted log stage).

Ready: yes
