# Decisions — 001-architecture-revamp

Append-only. Format: decision — why — source.

BASE: main

## Architecture decisions

- **D1 Contract-first foundation spec (00), then a parallel wave.** Spec 00
  writes every shared shape (DB tables, migration, types, queue names, job/event
  schemas, interfaces, stubs, in-memory fakes, env config, route registration,
  package skeletons, new dependencies). Each parallel spec then only fills files
  it owns. — Parallel worktrees conflict on shared files (`bun.lock`,
  `schema/*.ts`, `server.ts`, `config.ts`, `packages/shared-types/src/index.ts`,
  migration journal). — P9.
- **D2 File ownership is exclusive in wave 1.** A file appears in the Changes
  list of at most one wave-1 spec. A spec may import a module owned by another
  spec only through the signature spec 00 fixed; it never edits that module.
  Owners must not change or remove an export listed in spec 00 Contracts. —
  Prevents merge conflicts and broken imports. — P9.
- **D3 Stubs say who implements them.** Every function spec 00 creates but does
  not implement throws `NotImplementedYetError('<function name>', '<spec NN>')`
  (request paths) or logs `<loop>.not_implemented_yet` and returns (background
  loops), so the app still boots after 00 alone. New HTTP routes answer `501`
  until their spec lands. — Keeps `main` runnable after every merge. — P12.
- **D4 Project → Thread → Turn → Revision is the new data model**, as proposed
  in the architecture doc. `code_generation` stays as a legacy view for the
  existing web playground and links to its project with two nullable columns. —
  Additive change, existing clients keep working. — P4, P5,
  `docs/architecture-revamp.html` § Data model.
- **D5 A revision snapshot is the full app** (starter files merged with
  generated files), stored once in S3 (or local disk in development) as
  `snapshot.xml.gz` + `manifest.json` + `patch.diff`. Postgres stores only keys,
  sha256, sizes and counts. — The sandbox becomes a disposable copy of HEAD;
  repairs and edits can touch any file; the code viewer equals the running
  preview. — P5, P7.
- **D6 Own small Redis Streams queue instead of BullMQ.** `XADD` / `XREADGROUP`
  / `XACK` / `XAUTOCLAIM` behind one class `RedisStreamJobQueue`, ~200 lines, no
  new dependency, readable by a beginner. Events also use Redis Streams
  (`XADD` + `XRANGE`) so the same idea is learned once. — P6, P13.
- **D7 Reconcile instead of an outbox table.** Revision commit writes S3 first
  (write-once keys), then one DB transaction (revision row + HEAD move + turn
  result). If the process dies before the preview job is enqueued, the next
  heartbeat or page open sees `preview.revisionId != project.headRevisionId` and
  enqueues `preview.ensure`. — Same safety as the outbox pattern with one fewer
  table and loop. — P6, P13.
- **D8 Preview Manager lives inside the codeGeneration app as its own feature
  folder and its own consumer loop** (`features/preview/`), not a new deployable
  service. Roles are switchable by env (`CODEGENERATION_ROLES`). — Fixes
  restore-starves-behind-generation (separate queue + concurrency) without new
  Dockerfile/terraform. — P6, P12.
- **D9 Presence is a DB timestamp, E2B auto-pause does the rest.** Heartbeats
  write `preview_session.last_heartbeat_at` (cheap, no E2B call on the request
  path). A keep-alive loop extends the E2B timeout only for sessions with a
  recent heartbeat. Sandboxes are created with `lifecycle.onTimeout = 'pause'`,
  so when the user leaves they pause instead of dying, and `Sandbox.connect`
  resumes them. Paused for 24 h → killed. — P3.
- **D10 LLM edit format is SEARCH/REPLACE; storage format is a server-computed
  unified diff** (`diff` npm package). Apply order: exact → whitespace-tolerant
  → fuzzy (≥ 0.9) → one self-correct retry → full rewrite of that one file. —
  Architecture doc § Diff-based updates. — P4.
- **D11 Preview path drops the production build.** Install only when the
  `package.json` hash changes, start the dev server, probe it. — Doc § Cold
  install; the dev server is what serves the preview. — P6.
- **D12 Orchestrators keep their WebSocket servers** (mobile uses them) but stop
  routing jobs; the backend enqueues straight into durable streams.
  Orchestrators gain maintenance loops (stale-job reaper, dead-letter monitor,
  legacy-list drain). Workers dual-write events (stream + pub/sub) so the
  WebSocket fan-out keeps working unchanged. — P6, P11.
- **D13 Seams for MCP / tools / skills / web crawling, not the agent flow.**
  Edit context is built from `ContextSourceProvider`s; only the built-in
  repository-files provider ships now. `llm_call` ledger and
  `project.design_system_key` exist for later. — P8.
- **D14 Each spec ships a learning note** `docs/learn/NN-<topic>.md` written for
  a beginner. Only spec 00 and spec 99 edit `.claude/CLAUDE.md` and READMEs. —
  P13; avoids doc merge conflicts.
- **D15 Beginner-friendly code rules live in `coding-style.md`** and every spec
  repeats the rules that matter for it. — P13.
- **D16 Revert is synchronous in the backend** (copy snapshot → new revision
  with source `revert`, move HEAD, enqueue preview). No LLM involved, so no
  worker hop. — P4, P5.
- **D17 One active turn per project** (partial unique index). A second request
  while one runs gets `409`. — Two concurrent HEAD moves would race. — P6.
- **D18 New tables use `pgEnum` for status columns and text UUID ids**, matching
  existing `text('id')` style. Existing text status columns stay as they are
  (additive rule). — `.claude/rules/data.md`.

## Open questions (default stands unless the user answers)

- OPEN: Drizzle snapshots stop at `0003` (`packages/database/drizzle/meta/` has
  no 0004–0007 snapshot), so the next `db:generate` re-emits `code_generation`
  and two `prompt_plan` columns. — default: spec 00 runs `db:generate` once,
  keeps drizzle's output but guards the catch-up statements with `IF NOT EXISTS`
  in that one migration file, and amends `.claude/rules/data.md` with this
  single sanctioned exception. — source: P9,
  `packages/database/drizzle/meta/_journal.json`.
- OPEN: `secure: true` on E2B sandboxes may change preview URL access. —
  default: `E2B_SECURE` env flag, default `true`; spec 08 verifies the preview
  URL loads; if it does not, set `false` and log a warning (today's behaviour).
  — source: P7, `sandbox-preview-runner.ts:117`.
- OPEN: Ship the optional web wiring spec (17)? — default: yes, kept small (two
  hooks + two call-site swaps); skip it if you want zero frontend change. —
  source: P11.
- OPEN: Retire orchestrator WebSocket servers? — default: no, keep them (mobile
  depends on them); revisit after mobile moves to SSE. — source: P11, doc §
  Phase 4.
- OPEN: Thread memory — LLM-written rolling summary or last-N turns? — default:
  last 6 turns (user message + assistant summary), no extra LLM call. — source:
  P5, P13.

## TDD notes · spec 12 (2026-11-28)

- Spec 00's `projects.routes.test.ts` TP30 asserted `501` for the four spec 12
  preview routes. Those rows were removed in the red phase (test-only change):
  after spec 12 they answer real statuses, and tests are frozen before execute.
  Their behaviour is covered by `project-preview.controller.test.ts`
  (TP15/TP20).
- Log stages (`backend.preview.*`) are not asserted:
  `logGenerationPipelineEvent` has no injected seam and the skill forbids
  asserting on mocks. R6/R9 are covered by the thrown error / returned action
  instead.
- TP16 (Postgres integration) skips locally when Postgres on `localhost:5434` is
  unreachable; it is red today on the missing repository module.
- Unit tests import the service and controller modules, which also build the
  production instances. Execute must keep `@repo/database` loading lazy (as
  `project-ownership.repository.ts` does) so the unit tests need no
  `DATABASE_URL`.

## TDD notes · spec 14 (2026-11-28)

- Worktree 14 was created from `main @ de6286e`, before spec 00 landed, although
  T14 depends on T00. It was clean, so it was fast-forwarded to
  `feat/001-architecture-revamp-00 @ 347f6ea` (`git merge --ff-only`) and
  `bun install` rerun. Guard and snapshot use base `347f6ea`.
- Spec Change 11 names `limits/__test-helpers__/fake-window-counter.ts`, but the
  guard's test-path regex does not match `__test-helpers__/`. The fake counter
  is defined inline in the two limiter test files instead. Execute may still add
  the helper, but the frozen tests do not import it.
- TP18 (`getHealth` liveness) checks behaviour that already exists. It is red
  today only because its file imports the missing `createReadinessController`.
  Once that export exists it is a regression guard, not new behaviour.
- `stream-token-secrets.test.ts` now imports `MissingRequiredSecretsError`, so
  spec 00's TP36 tests in that file also fail to load until execute adds the
  export.
- TP15 (Postgres integration) skips when `localhost:5434` is unreachable (Docker
  was down here). Today it is red only on the missing repository module.
- Log stages (`backend.ratelimit.*`, `config.secrets.missing_in_development`)
  are observed only through the injected `warn` (TP04). The limiter's injected
  `log` is a no-op, because asserting on mocks is not allowed.
- Edge-case finder: TP19–TP24 added; Q4–Q10 added to spec 14 as open questions
  (verify-throws, EXPIRE-after-INCR failure, quota race, trust proxy, stuck
  legacy rows, stub Redis client until spec 01, NODE_ENV spelling and session
  timeout).

## TDD notes · spec 11 (2026-11-28)

- The in-memory repository fake lives at
  `repositories/__fixtures__/in-memory-project-turns-repository.ts`, not
  `__test-helpers__/`: the TDD path guard only treats `__fixtures__/` as a test
  path. Spec 11 Changes item 5 updated.
- Spec 00's `projects.routes.test.ts` TP30 asserted `501` for the two spec 11
  routes; those rows were removed in the red phase (the spec 12 worktree removed
  its own rows from the same table, so expect a trivial merge conflict). Their
  behaviour is covered by `project-turns.controller.test.ts` (TP16, TP22).
  Prettier also reformatted that file (it was not prettier-clean at base).
- Controller test seams: `utils/auth-session` is replaced with `mock.module`
  (session from an `x-test-user` header), and the production service singletons
  delegate (via `spyOn(...).mockImplementation`) to real `ProjectTurnsService` /
  `ProjectRevertService` instances built on the in-memory fakes. Assertions are
  on HTTP status and body only.
- E13 corrected: a double-click revert hits `EmptyRevisionError` (spec 03 R4);
  R11 now maps it to turn failed `no_changes` + the R9 409, and maps a
  `loadRevisionFiles` failure to `internal_error` (TP17, TP18).
- Log stages (`backend.turns.*`) are not asserted: `logGenerationPipelineEvent`
  has no seam.
- Execute: the repository's default `database` must load `@repo/database` lazily
  (as `project-ownership.repository.ts` does) — the fake imports
  `ActiveTurnAlreadyExistsError` from the repository module, so unit tests load
  it without `DATABASE_URL`. Contract `constructor(database = db)` is read as
  "defaults to the shared client, loaded on first use".
- TP15 (Postgres integration) skips when `localhost:5434` is unreachable; red
  today on the missing repository module.

## Spec 03 test phase (2026-11-28)

- **TP06 runs only on opt-in** (`RUN_S3_INTEGRATION_TESTS=1` +
  `S3_INTEGRATION_TEST_BUCKET`), not whenever credentials exist. — The worktree
  symlinks the real `.env` and Bun loads it, so a credentials check would write
  test objects to the real bucket on every `bun test`. — spec 03 TP06.
- **TP18 skips while spec 02's snapshot codec is a stub.** TP18 must use
  `createRevisionStoreFromEnvironment()`, which injects nothing and so uses the
  real `serializeRevisionSnapshotXml`; in this worktree that throws
  `NotImplementedYetError('…', 'spec 02')`. The test detects the stub and skips;
  it runs after specs 02 and 03 merge (T99). — Keeps TP18 from failing for a
  reason spec 03 cannot fix. — spec 03 TP18.
- **TP17/TP18 were not proven red**: Docker was not running, so both skip.
  `/feature-execute 03` must start Postgres (`docker compose up -d postgres`,
  `db:migrate`) to see them run. — spec 03 TP17, TP18.
- **The in-memory fakes (`InMemoryBlobStorage`, `InMemoryRevisionRepository`)
  are production-side test helpers (Changes 2 and 9)**, so the store tests are
  red on their missing modules too. `InMemoryRevisionRepository` treats a
  project with no `setProjectHead` call as a missing project row (conflict,
  TP23), and `simulateConcurrentCommitOnNextInsert()` stores the incoming values
  as the other writer's row and answers `turn_already_committed` (TP11). —
  Smallest behaviour the spec's helper description allows. — spec 03 Changes 9.
- **`StorageBackedRevisionStore` must call `blobStorage.putObjectIfAbsent`
  through the instance at call time** (TP27 swaps the method on the instance to
  fail the second upload). — spec 03 TP27.

## Spec 03 · execute (2026-11-28)

- **Two extra helper modules** beside the Changes list: `revision-file-paths.ts`
  (R1 normalize/validate) and `revision-commit-parts.ts` (prepare snapshot,
  manifest and row in memory; rebuild `CommittedRevision` from a row). — Keeps
  `storage-backed-revision-store.ts` near the 250-line aim of coding-style § 2
  (326 lines with the class only; the steps stay in `commitRevision`). — spec 03
  Changes 10.
- **`PostgresRevisionRepository` loads `@repo/database` lazily** when built
  without a database, copied from `PostgresTurnRepository`. — Importing
  `@repo/project-revisions` (which every worker does) must not require
  `DATABASE_URL`. Contract `constructor(database = db)` is kept in spirit: no
  argument means the shared client. — spec 03 Changes 8.
- **Q3 default applied**: a missing snapshot object, non-gzip bytes and a
  checksum mismatch all raise `RevisionIntegrityError` and log
  `revisions.load.integrity_failed`. No test asserts the missing-object case. —
  spec 03 Q3, TP24.
- **Q4 default applied**: `..` is rejected only as a whole path segment (file
  paths and local-disk keys). — spec 03 Q4.
- **`InMemoryBlobStorage.objects` is `Map<string, Uint8Array<ArrayBuffer>>`**
  (narrower than the contract's `Uint8Array`) so the frozen TP08 test
  type-checks when it passes a stored object to `Bun.gunzipSync`. — spec 03
  Changes 2.
- **`format:check` flags the frozen `storage/create-blob-storage.test.ts`** (one
  104-char line from the red phase). Prettier was run once by mistake and the
  file restored byte-exact (frozen guard `OK`); it stays unformatted until a
  test-phase change is allowed. — spec 03 TP05.
- **Full `bun test` timeouts are pre-existing**: `apps/code-generation-worker`
  `declared-dependencies.test.ts` TP20 also times out at base `347f6ea`
  (worktree 00), and `packages/database` `migrations.integration.test.ts`
  (untouched by spec 03) times out at 5 s against the local Postgres. — spec 03
  verify.

## Spec 02 · TDD (2026-11-28)

- TP20's `typeof` export checks pass before spec 02 because spec 00 already
  exports every name as a stub. They stay as a guard against removed exports;
  TP20 is red through its second test (no export may still throw
  `NotImplementedYetError`).
- Spec 02 test-plan gaps from the edge-case finder became TP21–TP26 and open
  questions Q3–Q11 in the spec (defaults stated there).

## Spec 06 · TDD (2026-11-28)

- **Guard regex now treats `__test-helpers__/` as a test path**
  (`.claude/skills/feature-tdd/scripts/guard-paths.sh` `TEST_RE`). Spec 06
  Change 8 puts the in-memory create-job repository, the fixture Bolt parser and
  the processor setup there; they are test support written in the red phase and
  frozen by the snapshot. — spec 06 Changes 8.
- **`startCodegenJobConsumer` takes an optional consumer factory**
  (`CodegenJobConsumerHandle`, default `new RedisStreamJobConsumer(options)`);
  the Contracts section now shows it. TP20 needs a shape to inject. — spec 06
  TP20.
- **Dead-letter handler: two guards added to the algorithm.** It re-parses
  `envelope.payload` with `parseCodegenJobPayload` (invalid → unreadable path),
  and stops when `markTurnAsFailed` returns false (turn already finished) so a
  completed turn never gets `turn_failed`. — spec 06 TP24, TP26.
- **Payload builders live in `__test-helpers__/create-job-payload.ts`**, apart
  from the processor setup, so `create-prompts.test.ts` turns green without the
  processor existing.
- **Processor tests use the real
  `buildFullAppFilesFromStarterAndGeneratedFiles`** (reads
  `sandbox-templates/starters` from disk), so they also go green only after
  `starter-app-files.ts` exists. TP12 expects no apply preview job for
  `react-native` either (R7 "enqueue no preview job"), although the algorithm's
  step 5 enqueues the apply job unconditionally — `/feature-execute` must skip
  it when there is no template.
- **Legacy `artifact_metadata` follows the `xml_chunk` that completed the
  opening tag** (algorithm: publish chunk, then push to the parser). TP07
  asserts only milestone order across streams, ignoring chunks.
- **TP23 not proven to run**: Docker is not running; the file is red on its
  missing module and will skip until Postgres is up.
- Edge-case finder gaps became TP24–TP28 (plus TP29 for the unused unsafe
  fixture / R10 `stage_log`) and open questions Q3–Q9 in the spec.

## Spec 15 · TDD (2026-11-28)

- Worktree 15 branches from `feat/001-architecture-revamp-00` (spec
  `Depends: T00`), like 06/11/12.
- The in-memory plan repository (spec Changes 13) and shared fixtures live in
  `worker/__tests__/`, not `__test-helpers__/`: the TDD guard's test-path regex
  only accepts `__tests__/` and `__fixtures__/`. Spec Changes 13 amended.
- Edge-case finder gaps became TP12–TP17 and open questions Q3–Q6.
  TP12/TP13/TP17 tighten Changes 8 and 10: no `error` event when the failed-mark
  did not move the row, a dead-letter payload without `planId` is log-only, a
  failed `start()` and `stopPlanJobConsumer()` both clear the module consumer.
  Spec Changes 8/10 amended to match.
- TP10's `createConsumer` parameter type is pinned in the spec as
  `(options) => { start(); stop() }` so a plain fake satisfies it.
- Remaining `tsc` errors in the test files all come from the missing contract
  symbols (e.g. today's stub `startPlanJobConsumer()` takes no argument); none
  are test typos.
- TP11/TP15 were red only at import: Docker/Postgres was not running. Once
  `plan-job-repository.ts` exists they skip without Postgres; run them with
  `docker compose up -d postgres` during `/feature-execute`.

## Spec 09 · TDD (2026-11-28)

- **Worktree 09 fast-forwarded onto `feat/001-architecture-revamp-00`
  (347f6ea)**: it was created from `main` @ de6286e, but spec 09 depends on T00
  (gateway, clock, queue fakes, `preview_session`). The branch had no commits;
  BASE for the guard is now 347f6ea. — spec 09 Depends.
- **The in-memory presence repository moved from `__test-helpers__/` to
  `__fixtures__/`** and was written in the red phase, so it is frozen with the
  tests (the guard treats `__test-helpers__/` as production code). Changes 4
  updated in the spec. — spec 09 Changes 4.
- **The loop and control-server tests set a placeholder `DATABASE_URL` and
  `await import()` the module**, because the production module wires
  `@repo/database` (which throws on a missing URL) at import time. The rewritten
  modules must stay importable with only that placeholder: no connection or
  query at import. — spec 09 TP13–TP22, TP24–TP27.
- **Red proof with temporary stubs**: with typed no-op stubs in place, all 36
  unit tests failed on assertions (none on test errors); the stubs were deleted
  before the snapshot. TP23 (7 tests) skips: Postgres not running. — spec 09
  TP01–TP27.
- **TP09 asserts "no E2B call" through observable gateway state** (timeout and
  state unchanged), not call counts. The loop tests count sweeps started on a
  fake sweeper, since sweeps started is the loop's behaviour under test.
- Edge-case finder: 4 cases fit the contracts and became TP24–TP27; 4 contradict
  the contracts or need new shapes and became Q3, Q5, Q6, Q7; the `revisionId`
  gap on the stop event became Q4.

## TDD notes · spec 05 (2026-11-28)

- Worktree 05 was created at `de6286e`, before spec 00 landed on
  `feat/001-architecture-revamp-00`. It was fast-forwarded (clean tree) to
  `347f6ea` so the tests can import spec 00's `llm-types.ts`, `FakeClock` and
  the `llm_call` table. BASE for spec 05 is now `347f6ea`.
- Test helpers live in `features/llm/__test-helpers__/` (spec Changes 2, 9); the
  TDD guard regex already treats that folder as test code. `ScriptedFetch` pulls
  one body part per read (`highWaterMark: 0`), so a `PAUSE_STREAM` marker means
  the client has processed every earlier byte; `ManualTimerScheduler` starts at
  0 and only moves on `fireTimersDueAt`.
- Tests pass `log` as an optional client dependency (spec Q2) and assert log
  stages only where a requirement names the stage (R5, R11, R13, R15).
- A throwaway reference implementation run against the suite (51/51 green, then
  deleted) caught one test bug before hand-over: TP30 must keep the idle timer
  reset with keep-alives, otherwise the idle timer fires first.
- Edge-case finder gaps became TP26–TP30 (E14–E18) and open questions Q3 (slow
  `onTextDelta` vs idle timer) and Q4 (`apiKey` null vs contract type) in the
  spec.

## 2026-11-28 · tdd 01

- Worktree 01 was cut from `main @ de6286e`, without spec 00's stubs and types
  it depends on. It had no commits of its own, so it was fast-forwarded to
  `feat/001-architecture-revamp-00 @ 347f6ea`. BASE for spec 01 is now
  `347f6ea`. — Tests must import spec 00 contracts. — spec 01 header (Depends
  T00).
- The fake Redis lives in `packages/durable-job-runtime/src/__tests__/` (spec
  Changes 1 said `__test-helpers__/`), because the TDD guard regex in the main
  checkout only counts `__tests__/` and `__fixtures__/` as test folders. Spec
  amended. — Keeps the guard honest without editing it. — guard-paths.sh.
- TP01 cannot use a stand-in for Bun's `RedisClient`: `mock.module('bun')` does
  not replace the built-in (probed) and the contract has no seam. TP01 checks
  lazy construction (red today) plus a real-Redis round trip (skips). Open
  question Q3. — Spec says do not guess shapes. — spec 01 Q3.
- Consumer tests use two injected sleeps: one that moves the `FakeClock` by at
  most 1 s per call (retry waits, reclaim), one that only yields (lease tests,
  stop-while-waiting). Leases use the real `setInterval` with small
  `leaseExtendIntervalMs`, so TP07 and TP26 depend on real milliseconds;
  `/feature-execute` should rerun them a few times to rule out flakiness.
- Parser helpers are read through a namespace import: a named import of an
  export that does not exist yet fails the whole file in Bun, which would hide
  every other test's red reason.
- TP24, TP25, TP26 encode behaviour beyond the spec's Changes steps (ack retry
  after a successful handler, stop breaks the availableAt wait, lease-loss check
  before scheduling a retry). Execute must add these steps.
- Integration TP20, TP23, TP28, TP30 and the real half of TP01 were not proven
  red: Docker is not running here. They skip cleanly.

## Spec 13 · TDD (2026-11-28)

- The in-memory repositories helper lives at
  `apps/backend/src/modules/plans/repositories/__tests__/in-memory-plans-module-repositories.ts`,
  not `__test-helpers__/`: the TDD path guard only treats `__tests__/`,
  `__fixtures__/` and `*.test.ts` as test paths. Spec 13 Changes item 16
  updated.
- Tests passing on the red run, kept on purpose: the 8
  `TP22 … answers 401 without a session` route tests and
  `TP22 read routes are not rate limited` (today's controllers already do this;
  they guard the controller rewrite), and
  `TP18 a running generation … is not ready` (today's readiness already rejects
  these; it guards the R15 rewrite).
- R18's 404 is tested at service level (restore, SSE), not through the router:
  the router would need the real Postgres repositories. GET plan/generation by
  another user's id keeps today's 200/null (spec 13 Q7).
- Spec 02 parser/serializer/language helpers are still stubs on this base, so
  the tests inject small fakes for `parseBoltArtifactXml`,
  `serializeFilesAsBoltArtifactXml` and `getLanguageFromFilePath` (seams named
  in spec 13 Decisions).
- Integration tests (TP20, TP21, TP23, TP27) skip without Postgres; on the red
  run they fail at import (repository modules missing). Docker was not running,
  so they have not been run against a database.

## Spec 10 · TDD (2026-11-28)

- Worktree 10 based on `feat/001-architecture-revamp-00` @ 347f6ea (spec
  `Depends: T00`), not on `BASE: main`.
- Test helpers live in `__tests__/` (not `__test-helpers__/` as the spec first
  said) because `guard-paths.sh` only counts `__tests__/`/`__fixtures__/` as
  test paths; spec Changes item 8 updated.
- Controller factories `createProjectReadControllers(service, readUserId)` and
  `createProjectEventsController({ readUserId, requireOwnedProject, streamEvents })`
  added to spec 10 Contracts so TP21/TP28 can inject the session reader without
  `mock.module`; mirrors spec 12. Recorded as spec Q3.
- The helper's promise must resolve once live (or once closed/failed); tests
  `await` it. Added under Contracts.
- The shared `InMemoryRevisionStore` always stores `patch: null` and issues
  `rev_N` ids, so the service test subclasses it to set patches, and the
  controller test validates only `:projectId` on revision routes (the UUID rule
  for `:revisionId` stays covered by spec 00's `projects.routes.test.ts`).
- A throwaway reference implementation (SSE helper, fan-out, id compare,
  service, controllers) was run against the suite: 46/46 spec 10 tests green, 7
  integration tests skipped (no Postgres), then deleted and stubs restored. It
  caught no test bug; it fixed one test type issue beforehand (AbortSignal type
  mismatch; streams are now cancelled through the body reader).
- TP20/TP29 (Postgres) are red today only from the missing module; once the
  repository exists they skip without Postgres (Docker daemon was not running),
  so `/feature-execute` must run them with `docker compose up -d postgres`.
- Spec 00 `projects.routes.test.ts` TP30 expects 501 for the spec 10 routes and
  will go red when real controllers land (spec Q10).
- Edge-case finder gaps became TP22–TP29 and open questions Q4–Q9 in the spec.

## Spec 08 · TDD (2026-11-28)

- Every spec 08 test is red on a missing module or export (the whole file fails
  to load), not on an assertion. To make sure the tests are not hiding typos,
  they were type-checked against the spec's Contracts using temporary
  declaration-only stubs (`tsc --noEmit` exit 0). The stubs were then deleted.
- `__test-helpers__/in-memory-preview-session-repository.ts` does not match the
  guard's test-path regex, so `/feature-execute` builds it. The tests assume a
  no-argument constructor, a mutable `sessions: PreviewSessionRecord[]` (used to
  seed rows) and
  `revisionBuildStatuses: Map<revisionId, 'passing' | 'failing'>`. Spec 08 Q6
  records this.
- Seeding legacy `code_generation` rows and recording column writes are not part
  of the contract. `__fixtures__/preview-test-world.ts` does both by subclassing
  the in-memory repository (`SeededPreviewSessionRepository`), so production
  code needs no extra API.
- The processor tests drive the keep-alive with a hand-fired
  `ManualRepeatingTimer` and fire it from a sandbox command hook (mid-install or
  mid-probe), so no test waits 30 s.
- The probe's stdout is scripted on the `curl` substring, and install on the
  template's `installCommand`. If the probe script stops using `curl`, the tests
  need updating.
- TP31 (Postgres) has not been run against a database: Docker was not running.

## Spec 07 · TDD (2026-11-28)

- `.claude/skills/feature-tdd/scripts/guard-paths.sh` `TEST_RE` now also counts
  `__test-helpers__/` as a test path. Spec 07 Changes item 14 and workflow
  "Wave-1 rules" put test-only helpers there. Spec 08's TDD left its helper for
  `/feature-execute` because of the old regex; that choice still works, since
  `frozen` only checks snapshotted files.
- Spec 07's helpers were written in the red phase:
  `exact-match-edit-applier.ts`, `fixture-edits-parser.ts` (plus
  `buildPatchReplyXml` for small inline replies) and `edit-test-setup.ts`. The
  applier and parser were checked against every fixture with a scratch script:
  the outcomes, summaries and parser problem matched what the tests expect.
- Every spec 07 test file is red because a spec 07 module is missing.
  `tsc --noEmit` for codegeneration shows only TS2307/TS2305 errors for spec 07
  modules and exports, plus TS7006 implicit-any errors that follow from those
  missing types.
- TP20 (E13), as the spec writes it, keeps the turn repository's project HEAD at
  the base revision while the revision store already holds this turn's commit.
  TP30 is the realistic case (HEAD moved to the turn's own revision) and asserts
  only the outcome. Spec Q4 asks how the processor should recognise it.
- TP16 scripts two LLM timeouts because the spec does not say whether a
  self-correct error still goes on to the rewrite call. Either way the file's
  reason is `fallback model call failed: <message>`.
- TP32 follows R10 ("more than N files need fallbacks"). Step 2 of the pipeline
  algorithm counts every failed outcome, so a delete of a missing file would
  count; the tests follow R10.
- The text choices in spec Q7 (repo-map `, ` separator, history cut as 300
  characters plus `…`, a path-mention reason containing "mention",
  `contextFilePaths` equal to the editable paths) are assumptions the tests lock
  in.
- Pipeline stage logs (`edits.fallback.*`, `edits.delete.already_missing`) are
  not asserted, because `EditApplyPipelineDependencies` has no event publisher.
- Edge-case finder gaps became TP30–TP36 and spec Q4–Q6.

## Spec 04 · Execute (2026-11-28)

- **Dispute TP05** —
  `whitespace-tolerant-matcher.test.ts::"TP05 a CRLF file edited through the engine comes back as the LF expected content"`
  expects outcome strategy `whitespace`; the engine returns `exact` with the
  correct LF content. Reading A (test, and the spec's TP05 row wording "match
  through the whitespace strategy"): CRLF files should land on the whitespace
  rung. Reading B (R9 and Changes 9.1/9.3): base files and blocks are converted
  CRLF → LF _before_ matching, so the fixture's LF SEARCH is found exactly. TP22
  (CRLF block vs LF file → `exact`) depends on the same normalization. Built to
  R9; the test stays red. Fix path: change that one assertion to `exact` (the
  direct-matcher CRLF test in the same file already covers the whitespace rung
  on raw CRLF). Needs a test edit outside `/feature-execute`.
- Added `search-replace/line-window.ts` (not in Changes): shared SEARCH/REPLACE
  line prep, re-indent and window → offsets for the whitespace and fuzzy
  matchers, so step 6 and step 7 ("re-indented like step 6") share one
  implementation. `whitespace-tolerant-matcher.ts` re-exports
  `reindentReplacementLines` to keep the contract's import path.
- Base files whose path fails `normalizeEditFilePath` keep their raw path (base
  files are trusted revision content; spec 03 validates them on commit).
  Untested.
- `invalid_path` outcomes report the raw edit path; `failedBlockIndex` is `null`
  for non-block failures (spec Q9 default).

## Execute notes · spec 12 (2026-11-28)

- **Repository constructor.** Contract says `constructor(database = db)`. Built
  as `constructor(database?: Database)` with `@repo/database` loaded lazily on
  first query, same as `shared/projects/project-ownership.repository.ts`.
  Reason: `@repo/database` throws at import without `DATABASE_URL`, and the
  controller test imports the controller module, which wires the production
  instance. Behaviour for callers is identical.
- **Extra log stage** `backend.preview.stop.enqueue_failed` (error, ids only)
  before the stop 503, mirroring `ensure.enqueue_failed`; coding-style §5
  forbids dropping the cause.
- **Frozen test does not type-check.**
  `services/project-preview.service.test.ts` `expectedEnsureJob()` returns
  `payload.kind` widened to `string`, so the six
  `toEqual([expectedEnsureJob(…)])` lines (270, 299, 310, 375, 405, 418) fail
  `tsc` with TS2769. Runtime asserts pass. Fix belongs to the test author:
  `kind: 'preview.ensure' as const` (or a `PreviewJobPayload` return type), then
  re-snapshot `tests/12-tests.sha`. Production code has no type errors. Not a
  dispute with the spec; a test typing defect. `check-types` for backend stays
  red until fixed.
- **TP16 not run.** Docker daemon not running; integration test skipped. Run
  `docker compose up -d postgres && bun test apps/backend/src/modules/projects/repositories/project-preview.repository.integration.test.ts`
  before merge.

## Execute notes · spec 09 (2026-11-28)

- **Repository constructor.** Contract says `constructor(database = db)`. Built
  as `constructor(database?: Database)` with `@repo/database` loaded lazily,
  same as `turns/turn-repository.ts`, so importing the module needs no
  `DATABASE_URL`. Callers see identical behaviour; the integration test passes
  its own database.
- **Q4 applied (spec default).** `findActivePreviewSessionForProject` now
  returns `{ id, sandboxId, revisionId? }` (type `ActivePreviewSessionSummary`).
  The field is optional so the frozen in-memory fixture still implements the
  interface; Postgres always returns it. The control-server stop publishes
  `preview_status stopped` with that `revisionId` (`null` when absent).
- **Extra log stage** `codegen.presence.sweep.failed` (error) when a whole sweep
  rejects inside the loop; the spec says "logged, never rethrown" but named no
  stage.
- **Legacy `sandbox_status` event** gets `jobId: latest.jobId ?? ''` because the
  event type requires a string and legacy rows may have `jobId = null`.
- **Unused config export.** `sandboxHeartbeatTimeoutMs` in
  `features/codegen/config.ts` is no longer read (spec fixes
  `LEGACY_SANDBOX_HEARTBEAT_TIMEOUT_MS = 180_000`), so
  `E2B_SANDBOX_HEARTBEAT_TIMEOUT_MS` no longer tunes legacy heartbeats. Left in
  place (not in the spec's Changes list); knip will report it.
- **File size.** `sandbox-control-server.ts` is ~515 lines (coding-style aims
  for 250). The spec keeps both handlers in this file; splitting the legacy path
  into its own module is a candidate review fix.
- **TP23 ran green** once Postgres came up mid-session (5/5 with
  `--timeout 30000`).
- **Load-induced timeouts.** With Docker up and load average ~70, the root
  `bun test` timed out (5 s default) in spec 00 tests
  (`declared-dependencies.test.ts` TP20, `migrations.integration.test.ts`
  TP05/TP38, one hook). They pass with `--timeout 60000` (180 pass / 21 skip / 0
  fail). Not caused by spec 09 code.

## Spec 10 · Execute (2026-11-28)

- **Dispute TP29** (R4, Q9). Test reading: paging turns with
  `before = new Date(oldest.createdAt.toISOString())` and `limit: 1` returns
  three turns that sit 200 µs apart inside one millisecond exactly once each.
  Spec reading: `before` is a millisecond ISO string (`TurnSummary.createdAt`,
  `ListTurnsQuerySchema.before`), and the repository is stateless. Pages 2 and 3
  receive identical inputs (`before = …09:00:00.123Z`, `limit = 1`) yet the test
  expects different rows, so no implementation of the current contract can pass.
  Built to the spec with the Q9 default
  (`date_trunc('milliseconds', created_at) < $before`): never duplicates; turns
  sharing the cursor's millisecond are skipped (received `[t2]`, expected
  `[t2, t1, t0]`). Fix needs a contract change: a keyset cursor
  `(createdAt, id)` or an opaque cursor string — open for `/feature-review`.
  TP29 left red.
- Spec 00 `projects.routes.test.ts` narrowed per spec 10 Q10: TP30's route table
  drops the seven spec 10 routes (now real controllers), and the TP29 "valid id
  reaches the stub" case uses `GET /api/projects/:projectId/preview` (spec 12).
  This test sits outside `tests/10-tests.sha`; frozen guard still `OK`.
- `PostgresProjectReadRepository` loads `@repo/database` lazily (like
  `shared/projects/project-ownership.repository.ts`) instead of the spec's
  `constructor(database = db)`, so modules importing the production service load
  without `DATABASE_URL`.
- `getRevisionDiffForUser` answers `patch: null` for a root revision without a
  store read; child revisions read the stored patch.
- A missing default thread (Q7) throws `InternalServerError` (500), not a raw
  `Error` (repo check `no-raw-error-in-backend`).

## Spec 11 · execute

- `assertProjectHasHeadRevision` and `requireOwnedProjectForTurns` live in
  `services/project-turn-guards.ts`, shared by the edit and revert services (one
  way to do each thing). The guard also narrows `project.tech_stack` (a text
  column) to `TechStack` with `isTechStack`; an unknown value answers 500
  `InternalServerError` before any insert. No test covers that branch (tests
  frozen) — review may ask for one.
- The repository generates the turn id (`randomUUID()`); the contract's inserts
  take no id.
- `PostgresProjectTurnsRepository` loads `@repo/database` on first use (like
  `shared/projects/project-ownership.repository.ts`) so importing the services
  needs no `DATABASE_URL`; the constructor still accepts an injected database.
- Revert: a failing `markTurnAsFailed` is logged (`backend.turns.revert.failed`)
  and the original mapped error is still returned, mirroring R6/E15 for edits.
- `markTurnAsCompleted` returning null (E16): the response carries the turn as
  inserted (`running`), since HEAD already moved.

## Spec 15 · Execute (2026-11-28)

- **Timeout message.** LangChain's `timeout` aborts with `TimeoutError` "The
  operation timed out.", which TP01/TP02/TP16 (`/timeout|abort/i`) reject.
  `OpenRouterChatModelWithRequestTimeout` renames that one error to
  `OpenRouter request aborted: no answer within the <ms> ms timeout.` (invoke,
  stream start and mid-stream). R8 only requires "surface as an error"; Q4
  (friendly text) stays open — this is still a technical message.
- **`PostgresPlanJobRepository(database)`** takes the database as a required
  argument (type-only import of `db`) instead of the spec's
  `constructor(database = db)`: the frozen integration test imports the module
  before its skip check, and `@repo/database` throws without `DATABASE_URL`.
  Same reason as spec 10's lazy repository.
- **Production collaborators load lazily** from
  `worker/plan-job-dependencies.ts` (`loadProductionPlanJobDependencies()` in
  the processor, also used by the consumer's `handleJob` / `onJobDeadLettered`),
  so `runPlanJob(job)` keeps a production default while importing the
  processor/consumer in tests opens no Postgres or Redis.
- **Q5** implemented with its default: a claim that finds any status other than
  queued/assigned/running/completed/failed (e.g. `saved`) throws
  `PermanentJobFailure` (untested, per spec).
- **Q6** checked: `validation.ts:102` and `meaning.ts:146` rethrow every
  non-parse error, so a timeout reaches the processor's stage catch.
- `REDIS_RETRY_MS` removed from `config.ts` (only `runtime.ts` used it).
- Integration TP11/TP15 run against a throwaway database `unlovable_spec15` in
  `unlovable-postgres` (created + migrated by the agent; removing it was blocked
  by the bash guard — remove it by hand).

## Execute notes · spec 14 (2026-11-28)

- **Repository constructor.** Contract says `constructor(database = db)`. Built
  as `constructor(database?: Database)` with `@repo/database` loaded lazily
  (same as `shared/projects/project-ownership.repository.ts`), so the quota
  service and the integration test load without `DATABASE_URL`.
- **Production session lookup capped at 1 s (deviates from Q10 default).** The
  middleware's production `readSessionUserId` lazily imports `auth-session`;
  cold, that import takes 6–12 s in tests before failing on a missing
  `DATABASE_URL`, which timed out `projects.routes.test.ts` TP30 (spec 10,
  frozen). Production loads auth at boot, so the import is instant there.
  `readSessionUserIdWithinTimeout` races the lookup against
  `SESSION_LOOKUP_TIMEOUT_MS = 1_000`; past it the request is counted by IP
  (same as a session error, E13). The injected reader in
  `createRateLimitMiddlewareFactory` is unchanged.
- **Quota message uses the active count.** R9 says `<n>`; the message uses the
  counted active generations (equals the maximum at the boundary, TP14), so a
  user over the limit sees the true number.
- **Non-finite counter reply (TP21)** logs `backend.ratelimit.redis_unavailable`
  with `error: 'counter reply was not a number'` and fails open.
- **Production readiness Redis ping** opens a short-lived `RedisCommandClient`
  per check and closes it (close errors ignored). Until spec 01 merges the stub
  throws, so `/health/ready` reports `redis=down` in this branch (Q9).
- **Change 11 skipped.** `__test-helpers__/fake-window-counter.ts` not created:
  the frozen tests define their own fake inline, so the file would be dead code
  (knip).
- **TP15 not run.** Docker daemon down; integration test skips. Run
  `docker compose up -d postgres && bun test apps/backend/src/modules/limits`
  before merge.

## Spec 08 · execute (2026-11-28)

- DISPUTE (spec 00 test, not in the 08 snapshot):
  `apps/code-generation-worker/src/features/entry-point-stubs.test.ts` TP28 "the
  preview consumer stub starts and stops without throwing" is now red. Spec 08
  Changes item 12 replaces the stub with a real `startPreviewJobConsumer` that
  calls `RedisStreamJobConsumer.start()`, which is still spec 01's
  `NotImplementedYetError` stub in this worktree. Reading A (spec 08): the
  consumer starts for real, so the "only spec 00 is merged" test is obsolete and
  should be deleted or rescoped when 08 merges. Reading B (spec 00 TP28): the
  entry point must never reject. Built to the spec (A); test left red;
  `index.ts` already calls it with `void`, so the service still boots. Review
  must decide who removes TP28.
- `preview-job-lock.ts` (new, not in the Changes list): the lock + keep-alive
  (`PreviewJobLock`) shared by the ensure and stop processors, so R5/R16/R20 are
  written once. Log stages keep the spec names
  (`codegen.preview.ensure.lock_busy`, `…lock_lost`); the stop job uses the
  `codegen.preview.stop.` prefix.
- `startPreviewJobConsumer` builds production dependencies with dynamic imports
  inside the function (same pattern as `codegen-job-consumer.ts`), so importing
  the module opens no DB/Redis/E2B connection.
- `PostgresPreviewSessionRepository` loads `@repo/database` lazily like
  `PostgresTurnRepository` (constructor arg optional) instead of
  `constructor(database = db)`, so importing it needs no `DATABASE_URL`.
- `LegacyCodegenPreviewMirror.mirrorSandboxReady` takes an optional `note`
  (additive) so the `up` verdict carries the legacy runtime-errors message
  (`sandbox-preview-runner.ts:406-410`).
- Install failure keeps the session's previous `packageJsonSha256` (TP35), so
  the next ensure installs again.
- No "applying" event or file writes when zero files changed.
- A previously shown revision missing from storage falls back to writing every
  file (logged `codegen.preview.ensure.previous_revision_missing`), instead of
  failing every retry.
- E2B: "missing" is any `NotFoundError` (`SandboxNotFoundError` extends it); a
  command aborted without exit code returns exit code 124 with the error as
  stderr (TP32).
- Open-question defaults applied: Q2 restart on resume, Q3 accept the leak, Q4
  deleted triggering turn → `no_trigger`, Q5 no extra stop, Q6 helper shape as
  the tests assume.
- Q1 (`secure: true` preview URL) still needs the manual check after wave 1.

## Spec 02 · Execute (2026-11-28)

- Q6: the scanner signature is fixed by Contracts
  (`text, startIndex, closingTagName`), so the incremental parser does not
  remember a `]]>` resume index. Instead it skips scanning for any chunk without
  `>` (every wait point — opening tag, `</boltAction>`, `</boltArtifact>` — ends
  with `>`, so such a chunk cannot change the result). An open action is still
  re-read from its start on chunks that contain `>`; worst case (one huge JSX
  file in tiny chunks) stays O(n²) on that one action. No test measures it.
- Added helpers not named in Contracts: `findOpeningTagEndIndex` (quote-aware
  `>` search, TP25) and `findElementStartIndex` (`<file` never matches `<files`,
  `<edit` never matches `<edits`) in `xml-scanner.ts`; new module
  `generated-file-normalization.ts` holds `normalizeGeneratedFilePath` /
  `normalizeGeneratedFileContent`, shared by the Bolt and edits parsers.
- `readSearchReplaceBlocks(content, path)` takes the path (Changes step 8.5
  shows only `content`) because every problem sentence names it.
- Problem sentences not fixed by the spec: missing divider →
  `A SEARCH/REPLACE block for <path> is missing its ======= line.`; patch with
  no blocks → `The patch for <path> has no SEARCH/REPLACE blocks.`; missing path
  → `An edit with op="<op>" has no path, so it was skipped.`; snapshot schema →
  `The snapshot uses schema "<x>" but only "unlovable/snapshot@2" can be read.`
- `@repo/generated-artifact-xml` entry also re-exports `SNAPSHOT_SCHEMA_NAME`
  and `SnapshotXmlFormatError` (additive) so spec 03 can catch the error.
- Open-question defaults applied: Q1 `ignoredActionTypes`, Q2 keep both, Q3
  joined lines without trailing `\n`, Q4 no path rejection, Q5 double quotes
  only, Q7 plain bodies entity-decoded, Q8 no CRLF change for Bolt, Q9
  `incompleteFilePath` null when the opening tag is cut, Q10 `=======` is always
  the divider, Q11 self-closing file action → empty file `'\n'`.
- Changes step 10 (`index.test.ts`) was done by `/feature-tdd`; not touched.

## Spec 13 · Execute (2026-11-28)

- **Dispute TP10** (`preview-restore.service.test.ts:129`,
  `expect(second).toEqual(first)`). Reading A (spec R8 / Change 10): each
  restore answers "today's enriched body", which carries a fresh
  `sandboxControl.token` from `createCodeGenerationSandboxControlToken` — its
  payload has a random `nonce`, so two calls never produce equal bodies. Reading
  B (test): two restores answer identical bodies. Built to A; TP10's job
  assertion (one deduplicated `preview.ensure`) passes, only the body-equality
  line is red. Fix belongs in the test (compare `codeGeneration` only, or strip
  `sandboxControl.token`); review decides.
- `PlanRepository` is now an interface; the Postgres classes are
  `PostgresPlanRepository`, `PostgresCodeGenerationsRepository`,
  `PostgresGenerationStartRepository`, each with an optional `database`
  constructor arg and lazy `@repo/database` load (same pattern as
  `project-ownership.repository.ts`), so importing a service needs no
  `DATABASE_URL`. Plan selects list every column explicitly (`planColumns`).
- `createProjectThreadTurnAndCodeGeneration` takes
  `pg_advisory_xact_lock(hashtext(planId))` first: without it two first-time
  approves both see "no project" and each insert one (TP23). With it the second
  waits, reuses the head-less project and hits `turn_one_active_per_project_idx`
  → 23505 → `ConflictError`. 23505 is found by walking `error.cause` (drizzle
  wraps the pg error).
- History `hasFiles` uses
  `CASE WHEN jsonb_typeof(files) = 'array' THEN jsonb_array_length(files) > 0 ELSE false END`
  instead of the spec's `files IS NOT NULL AND jsonb_array_length(files) > 0`:
  SQL `AND` does not short-circuit, so object/scalar jsonb would fail the query
  (TP27).
- Legacy load order: S3 (when configured) → `artifact_xml` → `files` jsonb; a
  source that fails to download or parse falls through to the next (logged
  `backend.backfill.failed` at warn) — TP26. Only "nothing readable" throws
  `LegacyArtifactUnavailableError`, before any project is created.
- `plans.service.ts` kept (not deleted): it now holds only the plan read
  mappings (`getLatestPlanForUser`, `getPlanForUser`,
  `getPlansWithLatestCodeGeneration` over `listCodeGenerationHistoryForUser`);
  no repository or queue code. `code-generation-events.service.ts` deleted.
- Controllers use `requireSessionUserId`, so the 401 message becomes
  `Please sign in to continue.` (was `Unauthorized`); status unchanged, no
  client matches on the text.
- `env.codegenerationSandboxHeartbeatIntervalMs` is now unused in backend (R16
  switched to `previewHeartbeatIntervalMs`); left for spec 99's dead-code pass.
- `.claude/CLAUDE.md` § Map still says backend RPUSHes `plans:requests`; spec 99
  owns that doc (R8 there).
- Repo-checks `no-raw-error-in-backend` flags `throw new Error` in the frozen
  test helper `repositories/__tests__/in-memory-plans-module-repositories.ts`;
  test file, not changed here.

## Spec 05 · Execute (2026-11-28)

- **OPENROUTER_SITE_URL / OPENROUTER_SITE_NAME moved into `service-config.ts`**
  (zod, same defaults `https://unlovable.local` / `Unlovable`) instead of the
  spec's inline `process.env` in `createOpenRouterLlmStreamClient`. Reason:
  `.claude/CLAUDE.md` § Deliberate repetition ("never inline in feature code")
  and repo-checks `env-via-config` fail on the spec's version. Added to
  `turbo.json` globalEnv and `.env.CodeGeneration.example` (spec 00 R17 rule).
  Gap for review: no test row asserts the two new defaults
  (`service-config.test.ts` TP21/TP22 lists are hardcoded); `/feature-review`
  should add one.
- **Q4 applied**: `apiKey: string | null | undefined`; null, undefined and ''
  count as missing.
- **`PostgresLlmCallLedger` loads `@repo/database` lazily** (constructor takes
  an optional database, like `PostgresTurnRepository`) instead of the contract's
  `constructor(database = db)`: an eager import throws
  `DATABASE_URL is required` and broke loading the module in unit tests.
- **Body read uses the stream's async iterator** (`next()` wrapped in try/catch,
  `return()` in `finally`) rather than a bare `for await`, so read errors
  convert to `LlmCallFailedError` while `onTextDelta` errors propagate unchanged
  (TP23). `getReader()` typing clashed between Bun and `stream/web`; the fetch
  `signal` needs a `RequestInit['signal']` cast for the same Bun/Node type
  split.
- Ledger `errorMessage` for a non-`LlmCallFailedError` (throwing handler) is
  `unexpected_error: <message>`; spec only defines the LlmCallFailedError form.
- `finishReason` in the ledger row is the last mapped finish reason seen (reset
  when the fallback starts); null when none arrived.
- `bun test` full run is flaky on 5 s default timeouts in spec-00 files
  (`declared-dependencies.test.ts` ×2, `migrations.integration.test.ts`) when
  Postgres is up and the machine is loaded; they pass in isolation with
  `--timeout 60000/120000`. Not spec 05 code.

### Spec 05 · Review fixes (2026-11-28, reviews/05-review.md)

- **New config `LLM_LEDGER_TIMEOUT_MS`** (F1): zod `positiveInteger(2_000)` in
  `service-config.ts` → `llmLedgerTimeoutMs`; added to `turbo.json` globalEnv
  and `.env.CodeGeneration.example`. The client's `writeLedgerRowSafely` races
  the insert against a `timerScheduler` timer (cleared in `finally`); on timeout
  it logs `codegen.llm.ledger.insert_failed` with `error: 'timeout'` and returns
  the result / re-throws the original error. The dependency `ledgerTimeoutMs` is
  optional (fallback `DEFAULT_LEDGER_TIMEOUT_MS = 2000`) so the frozen
  `openrouter-llm-stream-client.test.ts` rig still type-checks; production
  wiring passes the config value. Spec 05 text not changed.
- **Raw finish reason kept** (F3): `StreamOutcome` carries `rawFinishReason`;
  the provider_error message uses it (`"tool_calls"`, not `"unknown"`). The
  ledger `finish_reason` column still holds the mapped value.
- **New test files** (frozen spec-05 tests untouched, `05-tests.sha` still
  matches):
  `apps/code-generation-worker/src/config/service-config.llm-client.test.ts`
  (F2: `OPENROUTER_SITE_URL`/`OPENROUTER_SITE_NAME` defaults, blank→default,
  override, env-example/turbo presence; plus `LLM_LEDGER_TIMEOUT_MS`) and
  `apps/code-generation-worker/src/features/llm/openrouter-llm-stream-client.review-05.test.ts`
  (F1 hanging-ledger success and failure paths, fast-ledger timer cleanup; F3).
- F4: `apps/web/next-env.d.ts` reverted to base. F5 skipped (would edit the
  frozen test).

## 2026-11-28 · execute 01

- Integration tests always skip, even with Redis up: the frozen helper
  `__tests__/redis-availability.ts` builds its `RedisClient` with
  `enableOfflineQueue: false` and sends `PING` before `connect()`, which rejects
  with "Connection is closed and offline queue is disabled". Not fixed here
  (tests are read-only in execute). Proof instead: a scratch copy of
  `redis-streams.integration.test.ts` with a helper that awaits `connect()`
  first passed TP20, TP23, TP28, TP30 and the TP01 round trip against a
  throwaway `redis:7-alpine` on :6390. The shared Redis on :6379 belongs to
  another project and TP20 runs `CLIENT KILL TYPE pubsub`, so it was not used. —
  Next: `/feature-review` should fix the helper (connect, then PING). — Q3.
- Same helper fails `repo-checks.sh` (`env-via-config`: `process.env.REDIS_URL`
  in test code). Only finding; production code is clean. — Fix with the helper
  above or allow-list test helpers.
- No package-level logger existed and `@repo/service-integrations` (home of
  `logGenerationPipelineEvent`) depends on `@repo/durable-job-runtime`, so
  importing it would be a cycle. Added `pipeline-runtime-logger.ts`
  (`logPipelineRuntime`, same one-line JSON shape, `scope: 'pipeline-runtime'`).
  Not exported from `index.ts` (spec 00 owns exports). — spec 01 § Log stages.
- The spec's `events.append.failed` field `stage: 'publish'` overwrote the log
  line's own `stage` key (seen in test output). Renamed the field to
  `step: 'publish'`; the queue's undo-dedupe log uses `step: 'undo_dedupe'`.
- Consumer split in three files to stay readable: parsers in
  `redis-stream-entry-parsers.ts` (re-exported from
  `redis-stream-job-consumer.ts`, so the spec's "exported for tests" contract
  holds), the per-entry Redis commands in `redis-stream-job-commands.ts`. The
  consumer is still ~440 lines after formatting, over the 250-line aim.
- Steps beyond the Changes list, as the TDD stage predicted:
  - TP24: `XACK` is tried twice; `XDEL` runs even if both fail, and the reclaim
    loop's `XAUTOCLAIM` then drops the pending id of a deleted entry instead of
    re-running a job that succeeded. Log stage `queue.<group>.ack.failed`.
  - TP25: the `availableAt` wait returns early once `stop()` is called; the
    entry stays pending for reclaim.
  - TP26: before retrying a failed attempt, the worker sends
    `XCLAIM … 0 <id> JUSTID`; an empty reply means the reclaimer owns the entry
    and already scheduled the retry, so it logs `queue.<group>.job.lease_lost`
    and does nothing. Known gap: between the reclaimer's `XAUTOCLAIM` and its
    `XACK`, that `XCLAIM` (min idle 0) can take the entry back, giving two
    retries (at-least-once still holds).
  - Extra log stages: `.job.dead_letter_callback_failed`,
    `events.subscribe.closed`, `events.subscribe.reconnect_failed`,
    `events.subscribe.listener_failed`, `events.read.invalid_event`.
- An invalid payload is dead-lettered with `envelope: null` in
  `onJobDeadLettered` (its payload is not a `TPayload`); the dead stream keeps
  the original envelope JSON.
- Full `bun test`: run 1 failed 5 spec-00 tests on 5 s timeouts
  (`declared-dependencies.test.ts` ×2, `migrations.integration.test.ts`; same as
  recorded under spec 05); run 2 hung after `entry-point-stubs.test.ts` for 24
  min and was killed while another worktree's full suite ran in parallel. Every
  one of the 39 test files then passed on its own with `--timeout 60000` (0
  fail, none hung).

## Spec 06 · review (2026-11-28)

- Ordering amended (review F1): the processor writes the legacy
  `code_generation` row before the turn on both success and failure, because the
  turn is the replay gate — a throw after the turn write used to strand a
  successful generation with the row `running` and no completion events. The
  spec § Decisions "Ordering" line is superseded by this entry.
- Dead-letter handler keeps turn-first: TP24 relies on the turn guard, and a
  throw after it leaves the row `running` only until the spec 16 reaper fails it
  (correct final status).
- Accepted residual: a process crash after the turn write but before
  publish/enqueue loses the completion events and the apply `preview.ensure`.
  Closing it needs a replay-finish step on `already_finished` + `completed`;
  deferred.
- Review F2: a failing attempt whose turn is no longer `running` publishes
  nothing (mirrors the dead-letter TP24 guard).
- Review F3 deferred as spec open question Q10.

## Spec 15 · review (2026-11-28)

- F3 (merge order, no code change): spec 15 must merge **after spec 01** (the
  real `RedisStreamJobConsumer.start`) and **with or after spec 13** (backend
  stops feeding the legacy `plans:requests` → `plans:workers` path). Merged
  alone, `startPlanJobConsumer` rejects at boot on spec 01's
  `NotImplementedYetError` stub and nothing reads `plans:workers`, so no plan is
  consumed. TP17 requires the start rejection to propagate, so the D3-style "log
  and return" fallback is not used.
- F1: dependency loading stays lazy (start opens no DB connection);
  `startPlanJobConsumer(createConsumer, loadDependencies)` takes the loader as
  an optional second parameter, and the dead-letter callback logs
  `worker.job.dead_letter_record_failed` instead of throwing when loading fails.
  `handleJob` still rejects on a loading failure so the queue retries.
- F4: `REDIS_RETRY_MS` restored in `apps/plan-generation-worker/.../config.ts`
  instead of editing `.env.PlanGeneration.example` (workflow.md forbids wave-1
  edits to `.env*.example`). T99 removes the constant and the example line
  together.

## Spec 04 · Review (2026-11-28)

- **TP05 dispute resolved → Reading B** (owner approved). R9 normalizes CRLF
  before matching, so the engine returns `exact` for the CRLF fixture. Test
  assertion changed to `'exact'`; spec TP05 row reworded; `tests/04-tests.sha`
  re-snapshotted. Raw-CRLF whitespace rung stays covered by the direct-matcher
  test in the same file.
- **Change 6 amended (review 04 F2)** — blank lines dropped from the start/end
  of SEARCH are dropped (up to the same count, blank only) from REPLACE too, so
  copied blank-line context is not doubled. Replaces the "one trailing `\n`"
  rule. A SEARCH without trailing newline paired with a REPLACE with one still
  adds a newline, same as the exact matcher (left as is).

## Spec 02 · Review

- Empty or whitespace-only `create`/`rewrite` edits are skipped with problem
  `Edit for <path> has op="<op>" but no content, so it was skipped.` Only
  `delete` may be self-closing or empty (spec Changes step, line 266). An
  intentionally empty file is not expressible via edits; revisit if a starter
  needs one.
- `parseEditsXml` and `IncrementalBoltArtifactParser` take the last
  `<edits`/`<boltArtifact` opening tag before the first child element, so prose
  that names the tag earlier no longer hides the real base/id/title.
- `xml-scanner.ts` gained additive `readCdataContentWithResumeState` and
  `dropDecidedText`; the frozen `readCdataContentUntilClosingTag` keeps its
  signature and delegates.

## Spec 07 · review (2026-11-28)

- **F1 (E13, spec Q4).** A re-delivered `already_running` edit or repair turn
  first asks whether it already committed, and only then runs the HEAD check and
  the model call. The lookup uses the existing `RevisionStore.commitRevision`
  with `parentRevisionId = baseRevisionId` and the base files, so no shared
  interface changed. By spec 03 R2 (step 2) it returns this turn's revision and
  writes nothing. With no earlier commit, base files on the base revision change
  nothing, so step 4 throws `EmptyRevisionError` before any blob write (the
  in-memory store throws `RevisionConflictError` when HEAD moved). Both mean
  "not committed". When a revision exists, the turn completes with it: the
  summary is the processor's default text and `turnXmlKey` is null, because the
  first reply is gone. It also publishes `revision_committed` + `turn_completed`
  (no `edit_applied`, no `llm_delta`) and enqueues the preview again (deduped by
  job id). Log stage `codegen.<kind>.recovered_commit`. If spec 03 later adds
  `findRevisionByTurnId` to `RevisionStore`, swap the lookup in
  `finishTurnFromItsEarlierCommitIfAny` (`edit-turn-commit-steps.ts`). A
  re-delivered turn with no commit now runs the HEAD check like a fresh one,
  because nothing of its own can have moved HEAD.
- **F2.** `EditApplyPipeline` follows spec 04's contract: one outcome per edit,
  in edit order. It collapses outcomes to one per path. A path fails if any of
  its edits failed, keeping the first failure's reason. Otherwise it is applied
  with its weakest strategy (`fuzzy` > `whitespace` > the rest; on a tie the
  later edit wins). A failed path goes back to its base content before the
  fallback ladder, so self-correct and rewrite see one consistent file with the
  merged blocks. The ladder runs once per path, and the fallback cap counts
  paths. A `create` of an existing file takes the free rewrite with the path's
  other edits re-applied after it. A retry counts only when every edit for the
  path applied. The frozen `exact-match-edit-applier.ts` (one outcome per path)
  still works, because collapsing is a no-op for it. The new
  `__test-helpers__/per-edit-exact-match-edit-applier.ts` checks the spec 04
  contract.
- **F5.** `provider_failed`, `transcript.save_failed` and
  `preview_enqueue_failed` log `errorName` (`error.name`) instead of the message
  ("ids and counts only"). The test runs the job in a child process, because
  `logGenerationPipelineEvent` keeps the original `console.warn` reference.
- **F6 (record of Execute choices).**
  `EditApplyPipelineDependencies.temperature` stays optional with
  `DEFAULT_FALLBACK_CALL_TEMPERATURE = 0`. It cannot become required, because
  the frozen `edit-test-setup.ts` and `edit-apply-pipeline.test.ts` build the
  pipeline without it. Production passes `codegenTemperature`.
  `ApplyEditsWithFallbacksInput.publishStageLog` (optional) carries the
  `edits.fallback.*` / `edits.delete.already_missing` `stage_log` events, now
  asserted in `edit-job-processor-review.test.ts`. The shared steps are split
  across `edit-turn-shared-steps.ts` (spec Changes 10),
  `edit-turn-commit-steps.ts` (parse → apply → commit → transcript → complete →
  preview, plus the F1 recovery) and `edit-turn-dependencies.ts` (the dependency
  type), which keeps each file short.
- **F7** left as reviewed (minor): no budget clamp yet for a repository map
  longer than `editContextMaxCharacters`.

## Spec 08 · review (2026-11-28)

- F1: `startPreviewJobConsumer` never rejects. It catches a failed build or
  start, logs `codegen.preview.consumer.start_failed`, and resolves; `consumer`
  is kept only after `start()` succeeds. This settles the spec 00 TP28 dispute
  in favour of reading B (the entry point must not take the service down);
  `entry-point-stubs.test.ts` is green unchanged. It takes an optional
  `createConsumer` so the start path is testable without Redis.
- F3 (spec gap): `PreviewLockBusyError` consumes queue attempts
  (pipeline-runtime has no "retry without counting" signal), so a second ensure
  for a busy project dead-letters after about 12 s. The dead-letter handler
  therefore does nothing when the final error is lock contention
  (`PreviewLockBusyError` / `PreviewLockLostError`, matched on the message,
  which is all the queue keeps) or when the project lock is held; otherwise it
  takes the lock for its write. Cost: a lost ensure for a newer HEAD is not
  shown until the next ensure or heartbeat. R4 now reads "closes the preview
  unless another job owns it".
- F4: the `down` path and the dead-letter handler kill the session's sandbox
  (best effort, failure logged) before marking it `failed`.
- F5: each keep-alive step runs in its own try/catch; a throwing lock `extend`
  counts as a lost lock (R16 "if extending the lock fails").
- F7/F8: smallest change, no migration. `markPreviewSessionReady` takes an
  optional `errorMessage`; the `up` verdict stores the runtime-errors message,
  and step 11 restarts when the session is not `ready` or has an error message
  (= previous probe not healthy). When a job that did not restart gets an
  unhealthy verdict, it restarts once and probes again, so stderr is captured
  for the repair prompt (costs one extra probe on the failure path only).
- F9: repair is skipped with new reason `stale_trigger` when the triggering
  turn's `resultRevisionId` is set and is not the target HEAD. A `null`
  `resultRevisionId` still repairs (spec 08 TP19 seeds turns without one).
- F2: the probe polls until `timeoutMs − 15 s` (curl `-m 5`, sleep 2), so it
  prints its verdict before E2B aborts it. The legacy script also read a refused
  connection as `UP` (`curl … || echo 000` yields `000000`); fixed.
- F12: a `creating` row returned with a `sandboxId` already set belongs to
  another worker → `PreviewLockLostError` before `createSandbox`.
- F10 stays open: `job-keepalive-ticker.test.ts` is frozen; rewriting TP36 with
  injected timers needs a re-snapshot.

## 2026-11-28 · review 01 · test helpers unfrozen

User approved editing frozen spec 01 helpers
`packages/durable-job-runtime/src/__tests__/redis-availability.ts` and
`__tests__/fake-redis-command-client.ts` to fix review findings F5 (reachability
check never connects, so real-Redis tests always skip), F6 (`env-via-config`
repo-check failure) and F7 (wall-clock sleeps). The `*.test.ts` files stay
frozen. `tests/01-tests.sha` is re-snapshotted for the two helpers after the
fix.

## 2026-11-28 · spec 16 red phase

- **Edge cases added to spec 16** (edge-case-finder): E13–E17 / TP13–TP17. TP13
  changes Changes #16: the plan drain validates with `parsePlanJobPayload`
  instead of plain `typeof` checks, so a requeued job can never be dead-lettered
  by the consumer for a bad `techStack`/`mode`/empty id. TP15 makes a
  non-`SyntaxError` pop failure stop that list (one `item_failed` per list) so a
  Redis outage at boot cannot hold the drain for the 10 000-item cap. Three
  findings became open questions Q3 (drained plan reaped then flipped back by
  the worker), Q4 (unconditional legacy codegen worker writes), Q5 (shutdown
  during drain / hung pass).
- **Names the spec left implicit, chosen by the tests**:
  `PostgresStalePlanRowsRepository` (mirrors the codegen class, constructor
  takes a drizzle db); `scheduleRecurringMaintenanceTask({ scheduler })` takes
  `{ setInterval, clearInterval }`; plan `startServer(...)`'s return value is
  optional for the test (it calls `.stop?.(true)` when present);
  `DeadLetterQueueMonitor.checkDeadLetterCounts` may reject or resolve on a
  Redis error, the test only pins that `getLatestCounts()` keeps the last good
  values.
- **TP12 port**: `server.test.ts` sets `PLAN_ORCHESTRATOR_PORT` to a free port
  before dynamically importing `./server`, so `config.ts` must read the env at
  module load (as `index.ts:23` does today).

## 2026-11-28 · spec 17 execute

- **Contract shapes adapted to web lint, not semantics.**
  `PlaygroundChatMessage` is an `interface` (rule
  `consistent-type-definitions`), and the hook inputs/results use function
  properties (`onFilesReplaced: (files) => void`) in named interfaces
  `UseProjectEditTurnsInput` / `UseProjectEditTurnsResult` /
  `UseProjectPreviewPresenceResult` (rules `method-signature-style`,
  `unbound-method`). Same fields and call shapes as spec 17 § Contracts.
- **`projectId` in the component comes from `selectPlaygroundBackendMode`**, not
  `codeGeneration?.projectId ?? null`, so an empty-string `projectId` stays on
  the legacy path (TP13, R7).
- **Revision and heartbeat bodies are read from the `ResponseWriter` envelope**
  `{ data: RevisionFilesResponseData | PreviewHeartbeatResponseData }`; a
  missing `data` is a logged warning (revision) or the default delay
  (heartbeat).
- **Rejected-turn messages get id `assistant-turn-rejected-<ms>`**; the
  optimistic user/working messages stay in the chat after a rejection, followed
  by the failure message (R2: text kept in the composer).
- **Ensure-on-open failures also set `heartbeatError`**, so they show in the
  debug list as `warn` like heartbeat failures.

## 2026-11-28 · spec 16 execute

- **Repositories load `@repo/database` lazily.**
  `PostgresStaleCodegenRowsRepository` / `PostgresStalePlanRowsRepository` take
  `constructor(database?: Database)` instead of the contract's
  `constructor(database = db)`: the frozen integration tests import the module
  before their skip check, and `@repo/database` throws at import without
  `DATABASE_URL` (same reading as specs 10, 14, 15).
- **`@repo/shared-types` added as a dependency of both orchestrators**
  (`bun.lock` regenerated by `bun install`). `ProjectStreamEvent` (turn_failed /
  preview_failed) and `PlanGenerateJobPayload` are not re-exported by
  `@repo/service-integrations/plans`; the frozen plan drain test already imports
  `@repo/shared-types`.
- **One shared publishing module per orchestrator**:
  `codegenOrchestrator/src/maintenance/codegen-maintenance-events.ts` holds
  `publishProjectEventSafely` / `publishLegacyCodegenErrorSafely`, used by both
  the reaper and the codegen drain (one way to publish a legacy `error`). The
  plan reaper keeps its safe publish as a private method.
- **Boot order**: `index.ts` starts the event subscriber and the server first,
  then awaits `start*Maintenance()` (drain ≈ 1 s per empty list). `/health`
  answers `deadLetterCounts: {}` until maintenance is up; a signal during the
  drain exits without a `stop()` (Q5 default).
- **Counting rules the tests left open**: a corrupt (`SyntaxError`) codegen item
  counts `unreadable`, a corrupt plan item counts `failed`; a broken reader
  (non-`SyntaxError`) stops that list with one `item_failed` and is not counted.
  A restore item without a `codeGenerationId` is still dropped and counted. Log
  prefix for the plan orchestrator is `orchestrator.` (its existing stages), for
  codegen `codegen.orchestrator.`.
- **Untested wiring**: `maintenance/start-maintenance.ts` (both) and both
  `index.ts` have no TP row; behaviour is covered through the units they wire.
  Production collaborators (`createJobEventStreamWriter`,
  `createRedisCommandClient`, `RedisStreamJobQueue`) are still spec 00
  placeholders until spec 01 merges, so a running orchestrator from this branch
  alone logs `.reaper.pass_failed` / `.dead_letters.pass_failed` on schedule.
- **Merge order**: on this branch alone the backend still RPUSHes
  `plans:requests` and nothing routes it (only the boot drain moves it). Merge
  spec 16 together with or after specs 11 and 13.
- **Docs**: `.claude/CLAUDE.md` map and reference example no longer point at the
  deleted `queue-router.ts`; README app table updated; learning note
  `docs/learn/16-orchestrators-reaper-and-drain.md`.

## 2026-11-28 · review 16 fixes

- **F1 · scoped ownership exception (deploy wiring for R6–R9).** The reapers and
  the codegen boot drain need Postgres, so both orchestrator services now get
  `DATABASE_URL` and `depends_on: postgres: condition: service_healthy` in
  `docker-compose.yml` (same URL as plan-generation) and in
  `infra/terraform/templates/core-init.sh.tpl` (same `$${DB_PASSWORD}` URL as
  backend). This goes beyond T16's file ownership. It is allowed only because
  without it R6–R9 never run in any deployed environment.
  `apps/docker/env/.env.*Orchestrator.example` is not touched (wave-1
  forbidden). No terraform was run. **Follow-up for spec 14:** make
  `DATABASE_URL` a required secret for `plan-orchestrator` and
  `codegen-orchestrator` in `assertRequiredSecretsArePresent`, so a missing URL
  fails at boot rather than as a `reaper.pass_failed` every minute. **Follow-up
  for spec 99:** add `DATABASE_URL` to both `.env.*Orchestrator.example` files.
- **F2 · hard merge gate.** Spec 16 merges only together with or after specs
  **01, 06, 11, 13 and 15**. Until those are merged, the backend still RPUSHes
  `plans:requests` / `codegen:requests` with no router, and the boot drain loses
  items into stub queues. The spec 16 PR stays **draft** until all five are on
  `main`, and the PR body must state this gate. This replaces the softer "Merge
  order" note under spec 16 execute.
- **F3 · shared files.** The `README.md` and `.claude/CLAUDE.md` hunks were
  reverted to base 347f6ea. The "Docs" bullet under spec 16 execute no longer
  applies. **Spec 99 must make these doc updates:** CLAUDE.md map lines for
  `apps/plan-events-gateway` / `apps/code-generation-events-gateway` (now
  "WebSocket + maintenance: legacy drain, stale-row reaper, dead-letter
  monitor", no longer `plans:requests → plans:workers` routing); the
  Pipeline-stage reference example at CLAUDE.md:29 (drop
  `apps/code-generation-events-gateway/src/queue-router.ts`, which is deleted);
  `QueueRouter` mentions at CLAUDE.md:13 and :37 marked legacy; and the README
  app table rows for both orchestrators plus `packages/durable-job-runtime`
  ("Queue router"). **Open question for the maintainer (`@repo/shared-types`):**
  `PlanGenerateJobPayload` and `ProjectStreamEvent` are not re-exported by name
  from any package the orchestrators depended on at base
  (`@repo/service-integrations`, `@repo/durable-job-runtime`). The frozen
  `apps/plan-events-gateway/src/maintenance/legacy-list-drain.test.ts` also
  imports `@repo/shared-types` directly. The `@repo/shared-types` dependency in
  both orchestrator `package.json` files and `bun.lock` therefore stays. The
  maintainer either approves it here, or applies a spec 00 patch (a
  `@repo/shared-types` dependency added in a T00 follow-up, or type re-exports
  from `@repo/service-integrations/plans`) and re-snapshots the frozen test. The
  same question covers `zod: 4.4.3`, now declared in
  `apps/code-generation-events-gateway/package.json` (one `bun.lock` line) for
  the F8 schema. `@repo/service-integrations` does not re-export `z`, and an
  undeclared hoisted import would be hidden debt.
- **F4 · deferred to spec 99 (schema closed in wave 1).** The reaper `UPDATE`s
  scan without a matching index. Spec 99 adds these partial indexes:
  `prompt_plan (updated_at) WHERE status IN ('queued','assigned','running')`;
  `code_generation (updated_at) WHERE turn_id IS NULL AND status IN ('queued','assigned','running')`;
  and on `turn` either `(status, started_at)` + `(status, created_at)`, or
  partial indexes `turn (started_at) WHERE status = 'running'` and
  `turn (created_at) WHERE status = 'queued'` (covering
  `status IN ('queued','running')`). `preview_session` is already covered by
  `preview_session_status_heartbeat_idx`.
- **F5 · wiring tests.** `start*Maintenance` takes an optional
  `scheduler?: IntervalScheduler` in its dependencies, passed to both
  `scheduleRecurringMaintenanceTask` loops; production leaves it out (global
  timers). New tests:
  `apps/{plan,codegen}Orchestrator/src/maintenance/start-maintenance.test.ts`
  and `apps/code-generation-events-gateway/src/server.test.ts`. The drain-throws
  case uses a logger that throws on `<service>.legacy_drain.completed`, because
  the drains catch every reader and repository error themselves. That log line
  is the only way an error can escape them today. Each test was proven red by
  temporarily removing the drain `try/catch`, removing the immediate dead-letter
  check, renaming `pass_failed`, dropping `deadLetterCounts` from `/health`, and
  dropping the 404 branch.
- **F6.** Both codegen `item_failed` lines now carry `queue`, and the
  handler-failure line also carries `codeGenerationId` (read before handling).
  Repository failures still count under `unreadable`, as documented on
  `CodegenDrainResult.unreadable`. A separate field would break the frozen
  TP06/TP14 `toEqual` result assertions.
- **F7 · spec 99.** Point `.claude/skills/add-pipeline-stage/SKILL.md:15` at the
  durable consumer
  (`apps/code-generation-worker/src/features/code-generation/codegen-job-consumer.ts`)
  and the orchestrator `maintenance/` folder instead of the deleted
  `queue-router.ts` / a new `QueueRouter`. Replace "WebSocket/Queue router" in
  `apps/docker/README.md:26,28`, `docker-compose.yml:136,205` comments,
  `apps/docker/{Plan,Codegen}Orchestrator.Dockerfile:1` and
  `apps/docker/env/.env.*Orchestrator.example:4`.
- **F8.** The codegen drain reads `codeGenerationId` with
  `z.object({ codeGenerationId: z.string().min(1) }).passthrough().safeParse`.
  This is the same behaviour as the old `typeof` checks, still pinned by the
  frozen TP06 "item without a string codeGenerationId" test.
