# Review 08 — Preview manager worker (T08)

Base 347f6ea · files 24 (2 modified, 22 new, uncommitted) · tier deep

Paths below are relative to `apps/code-generation-worker/src/features/preview/`
unless they start with `apps/` or `packages/`.

Checks run:

- `bun test apps/code-generation-worker/src/features/preview`: pass (68/68; TP31
  ran against a reachable Postgres).
- `bun test apps/code-generation-worker`: fail (108 pass, 1 fail:
  `entry-point-stubs.test.ts` TP28, see F1).
- `bunx turbo run check-types --filter=code-generation-worker`: pass.
- `bash .claude/scripts/repo-checks.sh <wt> 347f6ea`: `OK`.
- Full verify: not run (review scope). Bun services have no lint script, so lint
  does not cover them.

## Findings

- **F1 · blocker · correctness** `apps/code-generation-worker/src/index.ts:31` +
  `preview-job-consumer.ts:153`
  - Intent: start the preview consumer without blocking boot. Decisions "Spec 08
    · execute" says "`index.ts` already calls it with `void`, so the service
    still boots".
  - Failure: `startPreviewJobConsumer` now does `await consumer.start()`. In
    this worktree that is spec 01's `NotImplementedYetError` stub. In production
    it is any Redis connect error at boot, or a throw from
    `createRevisionStoreFromEnvironment()` or a dynamic import. The rejected
    promise is discarded by `void`. Bun exits on an unhandled rejection: a
    scratch `void (async () => { throw … })()` exited with code 1 before a 200
    ms timer fired. Default `CODEGENERATION_ROLES` includes `preview`, so the
    whole service dies, including the legacy codegen worker and the sandbox
    control server. That is also why `entry-point-stubs.test.ts` TP28 is red.
  - Fix: catch inside `startPreviewJobConsumer` (log
    `codegen.preview.consumer.start_failed` with the error message, then rethrow
    only to an awaiting caller), or add `.catch(log)` at `index.ts:31`. Then
    settle the TP28 dispute by rescoping that test to "start failure is logged
    and the service keeps running", not deleting it. → fixed in
    apps/code-generation-worker/src/features/preview/preview-job-consumer.ts:156-171
    (test:
    apps/code-generation-worker/src/features/preview/preview-job-consumer.review.test.ts::a
    consumer that fails to start is logged, the start resolves and stop stays a
    no-op; also spec 00 `entry-point-stubs.test.ts` TP28 now green unchanged)

- **F2 · blocker · correctness** `dev-server-controller.ts:27` with
  `apps/code-generation-worker/src/config/service-config.ts:102`
  - Intent: R15, the `up` verdict (the server answers with an error) keeps the
    session `ready` with its URL so the in-app overlay is visible.
  - Failure: the probe script loops 60 times and sleeps 2 s after every
    non-2xx/3xx answer. That is at least 120 s before it prints `UP`.
    `PREVIEW_PROBE_TIMEOUT_MS` defaults to `120_000`, which is lower than the
    legacy `sandboxStartTimeoutMs` of 180 000 that this script was written for.
    So E2B aborts the command before `echo "$verdict"`. The gateway maps the
    abort to `{ exitCode: 124, stdout: '' }` (`e2b-sandbox-gateway.ts:174`) and
    the probe returns `down`.
  - Result: an app that answers 500 on every request always ends `failed` with
    no URL. `up` cannot be reached with the default config. TP22 passes only
    because the fake prints `UP` at once.
  - Fix: build the loop from the timeout, for example
    `iterations = floor((timeoutMs − margin) / 2000)`, and give `curl` a
    `--max-time`. Or print the running verdict on each iteration and read the
    last token of partial stdout. Add a test where the probe hits the timeout
    after the server answered 5xx, and expect `up`. → fixed in
    apps/code-generation-worker/src/features/preview/dev-server-controller.ts:34
    (deadline = timeoutMs − 15 s, curl `-m 5`; also fixed refused connection
    read as UP, `000000`) (test:
    apps/code-generation-worker/src/features/preview/dev-server-controller.review.test.ts::a
    server that answers 500 on every request is up within a 120000 ms probe
    timeout; …a refused connection (curl prints 000 and fails) is down, not up)

- **F3 · blocker · correctness** `preview-job-consumer.ts:49-75`
  - Intent: R4, a dead-lettered job closes the project's active preview.
  - Failure: `PreviewLockBusyError` counts as a failed attempt: `jobMaxAttempts`
    is 3 and `JOB_RETRY_DELAYS_MS` is `[2 s, 10 s, …]`. So the second ensure for
    a project dead-letters after about 12 s.
  - In that time the first ensure, which holds the lock, is still installing (up
    to 180 s) or probing (up to 120 s). Example: two quick edits produce
    `preview-ensure:p:rev4` and `…:rev5`.
  - The handler takes no lock and does not look at why the job died. It marks
    the session that the live job is working on as `failed` and publishes
    `preview_failed: The preview job failed too many times: Another worker is updating…`.
  - The live job's `markPreviewSessionReady` then does nothing, because it only
    moves active rows. The job still publishes `preview_ready` and
    `build_status passing`.
  - The client gets a contradiction. The next heartbeat (spec 09 R9) finds no
    active session and creates a second sandbox, so E1 "only one sandbox exists"
    fails.
  - The same thing happens for a job that died with `PreviewLockLostError`,
    whose session now belongs to another worker.
  - Fix: in the handler, try
    `lockProvider.acquireLock(buildPreviewLockKey(projectId))`. If it is busy,
    log and return. Also skip when `errorMessage` comes from
    `PreviewLockBusyError` or `PreviewLockLostError`. Add a TP30 case with the
    lock held. Record the spec gap, that lock-busy consumes attempts, in
    `decisions.md`. → fixed in
    apps/code-generation-worker/src/features/preview/preview-job-consumer.ts:74,84-96 +
    apps/code-generation-worker/src/features/preview/preview-errors.ts:29 (skip
    on lock-contention message or held lock; decision in decisions.md "Spec 08 ·
    review") (test:
    apps/code-generation-worker/src/features/preview/preview-job-consumer.review.test.ts::F3
    a dead-letter while another job holds the project lock leaves that job’s
    session alone; ::F3 a job that died only on lock contention does not fail
    the preview)

- **F4 · blocker · correctness (R8)** `preview-ensure-job-processor.ts:646-651`,
  `preview-job-consumer.ts:63`
  - Intent: R8, at most one sandbox per project.
  - Failure: verdict `down` (E6) and the dead-letter handler both mark the
    session `failed` but never kill its sandbox. That sandbox keeps running and
    then pauses on idle (`onTimeout: 'pause'`). Failed rows are not active, so:
    - `killLeftoverSandboxes`, which only kills sandboxes of sessions discarded
      in step 6, never sees it.
    - The spec 09 sweep, which only looks at `ready`/`paused` rows, never sees
      it.
  - The next ensure, or a heartbeat, creates a new sandbox. Every broken edit
    leaves one more paused sandbox per project, which is the exact cost spec 08
    sets out to remove.
  - Fix: kill the sandbox (`missing` is fine) before `markPreviewSessionFailed`
    in the `down` path and in the dead-letter handler, which needs
    `sandboxGateway` injected. Alternatively, have step 7 also kill the sandbox
    of the project's latest non-active session with `endedAt` set and a non-null
    `sandboxId`. Add a test: `down`, then a second ensure, gives exactly one
    live sandbox in `RecordingSandboxGateway`. → fixed in
    apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.ts:685
    and
    apps/code-generation-worker/src/features/preview/preview-job-consumer.ts:120
    (test:
    apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.review.test.ts::a
    down preview kills its sandbox, so the next ensure leaves exactly one live
    sandbox;
    apps/code-generation-worker/src/features/preview/preview-job-consumer.review.test.ts::F4
    a dead-lettered job kills the failed session’s sandbox and frees the lock)

- **F5 · major · correctness (R16)** `preview-job-lock.ts:86-106`
  - Intent: if extending the lock fails, the job stops with
    `PreviewLockLostError` before its final write.
  - Failure: `handle.extend()` throwing, for example on a Redis timeout, does
    not set `hasLostLock`. The exception also skips steps 2 and 3 for that tick,
    so neither the job lease nor the sandbox timeout is extended.
  - With Redis flapping for longer than `previewLockTtlMs`, the lock expires and
    another worker takes it. This job never learns that and writes
    `ready`/`failed` over the other worker's result (E12). The missed lease
    extensions also let the consumer reclaim the job, so two workers run it.
  - Fix: run the three steps independently, each in its own try/catch. Track
    `lastSuccessfulLockExtendAt` and set `hasLostLock` once
    `now − lastSuccessfulLockExtendAt ≥ previewLockTtlMs`, or simply on any
    extend error. Add a test where `extend` rejects. → fixed in
    apps/code-generation-worker/src/features/preview/preview-job-lock.ts:89-124
    (test:
    apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.review.test.ts::a
    lock extend that throws counts as a lost lock, and the lease and sandbox
    timeout are still extended)

- **F6 · major · correctness (R2)** `e2b-sandbox-gateway.ts:109-112`
  - Intent: `killSandbox` returns `'missing'` when E2B no longer knows the
    sandbox.
  - Failure: in e2b 2.28, `Sandbox.kill` does not throw on 404. It returns
    `false` (`node_modules/e2b/dist/index.mjs` lines 3739-3741). The gateway
    ignores the boolean and returns `'killed'` for a sandbox that does not
    exist. `leftover_killed` logs the wrong result, and spec 09 callers that
    branch on `'missing'` take the wrong path.
  - TP05 passes because its fake `kill` throws `SandboxNotFoundError`, which the
    real SDK never does.
  - Fix: `return (await this.sandboxSdk.kill(...)) ? 'killed' : 'missing'`. Make
    the fake return `false` on not-found. → fixed in
    apps/code-generation-worker/src/features/preview/e2b-sandbox-gateway.ts:119
    (test:
    apps/code-generation-worker/src/features/preview/e2b-sandbox-gateway.review.test.ts::F6
    kill reports missing when E2B answers false for an unknown sandbox)

- **F7 · major · spec (R12)** `preview-ensure-job-processor.ts:579-582`
  - Intent: R12, restart the dev server when "the previous probe was not
    healthy".
  - Failure: the check is `session.status !== 'ready'`, but an `up` verdict also
    leaves the session `ready` (R15). Example: revision 4 probes `up`, then the
    repair commits revision 5 with the same package.json on a running sandbox.
    No restart happens, so a dev server stuck in an error state is never
    restarted, and the repair can only succeed through hot reload.
  - Fix: record the last verdict. One option: on `up`, write `errorMessage`
    through `markPreviewSessionReady` (or add a column) and restart when it is
    non-null. Add a TP17-style test for "previous `up` leads to a restart". →
    fixed in
    apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.ts:596 +
    :677 (`up` stores errorMessage via optional
    `markPreviewSessionReady.errorMessage`,
    apps/code-generation-worker/src/features/preview/preview-session-repository.ts)
    (test:
    apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.review.test.ts::a
    previous up verdict makes the next ensure restart the dev server before
    probing)

- **F8 · major · correctness (R14)** `preview-ensure-job-processor.ts:626-630`
  with `:261` and `:583`
  - Intent: the stderr tail feeds the repair prompt.
  - Failure: a new `DevServerController` is created per job, and stderr is
    captured only by the controller that started the server. On a reused,
    `ready` sandbox with unchanged package.json (the common edit path), there is
    no restart, so `readStderrTail()` is `''`.
  - When such an edit breaks the app (`up`/`down`), `errorText` is the constant
    `'The preview server did not respond.'`. A repair turn is created and
    enqueued with no error information, which uses up a repair attempt on a
    blind LLM call.
  - Fix: when the verdict is not `healthy` and this job did not restart the
    server, restart once and probe again, which captures stderr. Or start the
    server with stderr also written to a file in the sandbox (for example
    `/tmp/dev-server.log`) and read the last 6 000 characters with
    `runCommand('tail -c 6000 …')`. Add a test: reused ready session, edit,
    `down`, and the repair job's `errorText` contains the server error. → fixed
    in
    apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.ts:618
    (restart once and re-probe when unhealthy without a restart this job) (test:
    apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.review.test.ts::an
    edit that breaks a reused healthy preview restarts once so the repair gets
    the server error)

- **F9 · major · correctness (R14)** `preview-ensure-job-processor.ts:668-676`
  - Intent: repair the turn whose preview failed, with an attempt budget.
  - Failure: the job always targets HEAD (R6), but `parent` is
    `payload.triggeredByTurnId` even when HEAD came from another turn. Example:
    a late ensure from user edit T1 (rev 3) arrives after repair turn T2
    (attempt 2, limit 2) produced rev 5. Rev 5 fails, and a repair with parent
    T1 and attempt 1 is created. That bypasses the limit E7 enforces and can put
    the turn in T1's thread rather than T2's.
  - Fix: if `parent.resultRevisionId !== targetRevisionId`, skip with reason
    `no_trigger`. The turn that produced HEAD has its own ensure job. Add a
    test. → fixed in
    apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.ts:734
    (reason `stale_trigger` when trigger's non-null resultRevisionId ≠ HEAD)
    (test:
    apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.review.test.ts::a
    late ensure whose trigger turn did not produce HEAD starts no repair)

- **F10 · major · tests** `job-keepalive-ticker.test.ts:22,42,45,60,63`
  - Intent: TP36.
  - Failure: the tests use real `setInterval` and `Bun.sleep`.
    `.claude/rules/tests.md` says "no wall-clock sleeps; inject time". The
    assertions depend on timing, for example `tickCount ≥ 2` within 60 ms and
    "no tick within 30 ms after stop", so a loaded CI host can fail them.
  - Fix: give `createIntervalRepeatingTimer` optional
    `setInterval`/`clearInterval` arguments (default the globals, contract
    unchanged) and drive ticks by hand in the test. → not fixed:
    `job-keepalive-ticker.test.ts` is in the frozen snapshot
    `tests/08-tests.sha`; needs a re-snapshot decision.

- **F11 · major · tests** `preview-ensure-job-processor.ts:517-525`, `:669-672`
  - Intent: the definition of done says every added behaviour has a test that
    fails without it.
  - Failure: no test covers either of these:
    - the `RevisionNotFoundError` fallback for the previously shown revision
      (log `previous_revision_missing`, then write every file);
    - the Q4 default, where a deleted triggering turn ends as `no_trigger`.
  - Deleting either branch leaves the suite green.
  - Fix: add one processor test for each. → fixed (tests only) (test:
    apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.review.test.ts::a
    reused sandbox whose shown revision no longer exists gets every file of
    HEAD; ::a deleted triggering turn ends without a repair and with build
    status failing)

- **F12 · minor · correctness** `preview-ensure-job-processor.ts:376-383`
  - Intent: reuse the still-`creating` row.
  - Failure: if the lock has expired and another worker inserted a session
    first, `insertCreatingPreviewSession` returns that worker's active row
    (23505 path), possibly with a `sandboxId` already set. This job then creates
    a second sandbox and `setPreviewSessionSandboxId` overwrites the first,
    which orphans it. The index is meant to be "the last line of defence", but
    here it is bypassed.
  - Fix: if the returned row's id is not the one this job kept, or its
    `sandboxId` is non-null, throw `PreviewLockLostError` before
    `createSandbox`. → fixed in
    apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.ts:392
    (test:
    apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.review.test.ts::when
    the creating row returned already has a sandbox, the job stops with
    PreviewLockLostError and creates none)

- **F13 · minor · clarity** `e2b-sandbox-gateway.ts:32,197-202`
  - Failure: `connectedSandboxes` drops an entry only on kill, pause or
    not-found through this gateway. Sandboxes paused by E2B's idle timeout, or
    killed by another replica, stay in the map for the life of the process. Each
    cached handle is stale, and the map grows with every project ever previewed.
  - Fix: evict the entry in `extendSandboxTimeout` on `'missing'`, and when a
    job finishes, or cap the map with an LRU. → fixed in
    apps/code-generation-worker/src/features/preview/e2b-sandbox-gateway.ts:65,96,108
    (evict cached handle on not-found in state/extend/pause; no LRU) (test:
    apps/code-generation-worker/src/features/preview/e2b-sandbox-gateway.review.test.ts::F13
    after E2B reports the sandbox missing on extend, file writes no longer use
    the stale handle)

- **F14 · minor · logging** `preview-ensure-job-processor.ts:500,601,717`,
  `job-keepalive-ticker.ts:24`
  - Failure: `.claude/rules/workers-pipeline.md` asks for `{ jobId, ... }` on
    every log. `files_applied`, `probe_result`, `repair_enqueued`,
    `repair_skipped`, `install_skipped` and `keepalive.tick_failed` carry no
    `jobId`, and `tick_failed` has no `projectId` either. A failing tick or a
    probe result therefore cannot be traced to its job.
  - Fix: pass `job.context.jobId` (and `projectId`) into these calls. Give the
    timer a context argument or log from `PreviewJobLock`. → fixed in
    apps/code-generation-worker/src/features/preview/preview-ensure-job-processor.ts
    (jobId on every ensure log) and
    apps/code-generation-worker/src/features/preview/preview-job-lock.ts
    (keep-alive step failures log jobId + projectId as
    `…keepalive_step_failed`); `job-keepalive-ticker.ts` `tick_failed` left
    without context (rarely reached now) — no test (logging only)

## Checked and fine

- Spec coverage: R1–R20 are each built. TP01–TP40 each exist in the named file
  and assert outcomes. Nothing is built from Out of scope. `preview-job-lock.ts`
  and the optional `note` on `mirrorSandboxReady` are recorded in decisions.md.
- Layers: worker layout (consumer → processors → stage modules → repository →
  events). E2B is reached only through `e2b-sandbox-gateway.ts`. Shared helpers
  (`sanitizeGeneratedFilePath`, `getSandboxTemplateAlias`,
  `isUnfixableBuildError`, `logGenerationPipelineEvent`) are reused.
- Errors and validation: the payload is parsed with `parsePreviewJobPayload`. An
  unknown kind raises `PermanentJobFailure`. Every swallowed catch has a stage
  log and a comment.
- Security and tenancy: no new HTTP entry point. Every query is scoped by
  `projectId` or session id. Logs carry ids and counts, not file bodies or
  prompts.
- Data: no migration. Status writes are guarded by active status, as the spec's
  SQL table says. Lookups use the spec 00 partial unique index.
- Blast radius: the only importers of the changed exports are
  `apps/code-generation-worker/src/index.ts` and `entry-point-stubs.test.ts`,
  both covered in F1. `createE2bSandboxGateway` keeps its signature.
- Repo checks: `repo-checks.sh` printed `OK`.

## Lead verification

- F1 · confirmed — `index.ts:31` `void startPreviewJobConsumer()`;
  `RedisStreamJobConsumer.start` is still the spec 01 stub that throws
  `NotImplementedYetError`, so boot rejects unhandled. Fix inside
  `startPreviewJobConsumer`: catch, log `codegen.preview.consumer.start_failed`,
  resolve; assign `consumer` only after `start()` succeeds so
  `stopPreviewJobConsumer` stays a no-op. This also turns spec 00
  `entry-point-stubs.test.ts` TP28 green without editing it.
- F2 · confirmed — probe loop is 60 × (curl + `sleep 2`) ≥ 120 s before `UP`;
  `PREVIEW_PROBE_TIMEOUT_MS` default 120 000 (`service-config.ts:102`), and TP33
  maps a timed-out probe to `down`.
- F3 · confirmed — `JOB_MAX_ATTEMPTS` 3, `JOB_RETRY_DELAYS_MS` [2 s, 10 s, …]; a
  busy-lock job dead-letters in ~12 s and `createPreviewDeadLetterHandler` fails
  the session the lock holder is still building.
- F4 · confirmed — `down` path (`preview-ensure-job-processor.ts:647`) and
  dead-letter handler set `failed` without killing the sandbox; `failed` is not
  active, so the next ensure never lists it as a leftover.
- F5 · confirmed — `preview-job-lock.ts:89`: a throwing `handle.extend` aborts
  the tick before `hasLostLock`, `extendLease` and `extendSandboxTimeout`.
- F6 · confirmed — e2b 2.28.0 `Sandbox.kill` returns `false` on 404; gateway
  returns `'killed'`.
- F7 · confirmed — restart test is `session.status !== 'ready'`; the `up`
  verdict writes `ready`, so R12 "previous probe not healthy" is not honoured.
- F8 · confirmed — dev-server controller is built per job; without a restart its
  stderr tail is empty, so repair gets `NO_RESPONSE_MESSAGE`.
- F9 · confirmed — `parent` comes from `payload.triggeredByTurnId` regardless of
  which turn produced the HEAD being probed.
- F10 · confirmed, not fixable here — `.claude/rules/tests.md:13` forbids
  wall-clock sleeps, but `job-keepalive-ticker.test.ts` is in the frozen
  snapshot `tests/08-tests.sha`. Needs a decision (re-snapshot after rewriting
  TP36 deterministically). Stays open.
- F11 · confirmed — no test covers the previous-revision-missing fallback or the
  deleted-trigger `no_trigger` branch.

## Result

Findings: 4 blockers (F1–F4) · 7 majors (F5–F11) · 3 minors (F12–F14). All 14
confirmed.

- Fixed: F1, F2 (plus a second probe bug: a refused connection was read as
  `UP`), F3, F4, F5, F6, F7, F8, F9, F11 (coverage tests), F12, F13, F14. Each
  bug fix has a new `*.review.test.ts` test that failed before the fix.
- Open: **F10 (major).** `job-keepalive-ticker.test.ts` uses wall-clock timers,
  which breaks `.claude/rules/tests.md:13`. The file is in the frozen snapshot
  `08-tests.sha`. To close it: rewrite TP36 with injected timers and
  re-snapshot, recorded in decisions.md.
- Departures from the spec (recorded in decisions.md § Spec 08 · review):
  - R4 now skips the dead-letter close when the job failed on lock contention or
    another job holds the lock.
  - New repair-skip reason `stale_trigger`.
  - `markPreviewSessionReady` takes an optional `errorMessage`.
  - The spec text has not been amended yet.

Verify (inside the worktree, after the fixes):

- `bunx turbo run lint --filter='!mobile'` → pass (Bun services have no lint
  script, so codeGeneration is not covered)
- `bun run format:check` → fail (46 files flagged, all pre-existing; none are
  spec 08 files)
- `bunx turbo run check-types --filter='!mobile'` → pass
- `bun test` → pass (242 pass, 0 fail; spec 00 `entry-point-stubs` TP28 now
  green)
- `bunx turbo run build --filter='!mobile'` → pass
- `bash .claude/scripts/repo-checks.sh <wt> 347f6ea` → `OK`
- `guard-paths.sh frozen … 08-tests.sha` → `OK`
- Mobile checks → not run (no mobile change)
- `bunx knip` → not run (report only)

Ready: **no**. One major is open (F10).
