# Review 01 — Durable job queues and event streams

Base 347f6ea · files 17 (6 modified, 11 untracked) · tier deep

Commands run in the worktree:

- `bun test packages/durable-job-runtime` — pass (54 pass, 5 skip, 0 fail). All
  5 skips are real-Redis tests; see F5.
- `bunx turbo run check-types --filter=@repo/durable-job-runtime` — pass.
- `bash .claude/scripts/repo-checks.sh <wt> 347f6ea` — **fail**:
  `FAIL env-via-config: packages/durable-job-runtime/src/__tests__/redis-availability.ts`
  (F6).
- Lint — not run: `pipeline-runtime` has no lint script.
- Probes against a throwaway `redis:7-alpine` on :6392 (removed afterwards), Bun
  1.3.14. They confirmed F1, F3 and F5 and the fixes for F1 and F5.

## Findings

- **F1 · blocker · correctness**
  `packages/durable-job-runtime/src/job-event-stream.ts:147-151`, `:171-177` —
  intent: re-issue `SUBSCRIBE` after Bun reconnects a dropped subscriber, so
  that each message after the reconnect reaches `onMessage` again (R16, E17). ·
  failure: Bun keeps `handleMessage` in its own handler list across the
  reconnect. It does not send `SUBSCRIBE` again on the wire, which is why the
  resubscribe is needed. But `resubscribeAfterReconnect` calls
  `subscriber.subscribe(channel, handleMessage)` again, and that adds a second
  copy of the handler. Probe: subscribe, run `CLIENT KILL TYPE pubsub`, wait for
  the reconnect, then `appendEvent` once → `onMessage` runs **2** times. Each
  later reconnect adds another copy, so after k Redis restarts every live event
  reaches the SSE listener k+1 times. TP20
  (`redis-streams.integration.test.ts:183-205`) cannot see this: it keeps
  publishing until `received.length >= 2` and never checks the count per
  publish. · fix: in `resubscribeAfterReconnect`, first
  `await subscriber.unsubscribe(channel, handleMessage)` (in a try/catch), then
  `subscribe`. The probe gave exactly 1 delivery after 2 reconnects. In TP20,
  after the reconnect, publish once with a known `streamId`, wait, and assert
  that this id appears exactly once in `received`. → fixed in
  packages/durable-job-runtime/src/job-event-stream.ts:204 (removes the listener
  before subscribing again; subscriber seam `createSubscriberClient` added to
  `createJobEventStreamReader`) (test:
  packages/durable-job-runtime/src/job-event-stream.review.test.ts::after two
  reconnects each live event still reaches the listener exactly once)

- **F2 · major · correctness**
  `packages/durable-job-runtime/src/redis-stream-job-consumer.ts:159-160`,
  `:185-189`, `:216-228` — intent: after `stop()` the consumer reads nothing
  new, and `stop()` waits only for handlers already running (R12, E10, E19). ·
  failure: nothing checks `isStopping` between `XREADGROUP` returning and
  `runJobWithLease` adding the job to `inFlightJobs`. Two timings slip through.
  (a) `XREADGROUP` replies, then `stop()` runs and sees
  `inFlightJobs.size === 0`, so it closes the clients and returns at once. The
  loop then calls `processStreamEntry`, and the handler starts after `stop()`
  has already returned. (b) The retry wait's last `sleep(stepMs)` ends after
  `stop()` was called. The `while` condition at :216 is now false because the
  clock passed `availableAt`, so the `isStopping` check at :217 is skipped,
  `true` is returned, and the handler runs after `stop()`. In both cases the
  worker exits mid-job. `stop()` also never awaits `runningLoops`, so its
  `.stopped` log and its `abandonedJobs` count are wrong for these jobs. · fix:
  return early with `if (this.isStopping) return;` at the top of the `for` body
  (:159), and again after `waitUntilJobIsAvailable` and before `runJobWithLease`
  (:186). In `stop()`, also
  `await Promise.race([Promise.allSettled(this.runningLoops), <timeout>])`
  before closing the clients. Add a unit test that calls `stop()` from inside a
  fake `XREADGROUP` reply and asserts the handler is never called. → fixed in
  packages/durable-job-runtime/src/redis-stream-job-consumer.ts:173 (checks
  `isStopping` after XREADGROUP returns and counts the entry as in flight before
  the first await) and :207 (checks `isStopping` after the retry wait) (test:
  packages/durable-job-runtime/src/redis-stream-job-consumer.review.test.ts::a
  job read just before stop() is never handled and stays pending for reclaim;
  ::stop() during the last step of a retry wait leaves the job unhandled and
  pending)

- **F3 · major · correctness**
  `packages/durable-job-runtime/src/redis-stream-job-consumer.ts:111`, `:241`;
  `packages/durable-job-runtime/src/redis-command-client.ts:20` — intent:
  `stop()` closes the command clients, and a job still running after 30 s "stays
  pending for reclaim" (R12, E10). · failure: `stop()` closes the sockets but
  never clears the lease `setInterval` of an abandoned job. The wrapper's `send`
  runs `if (!client.connected) await client.connect()`, and the probe showed
  `send` after `close()` succeeds with `PING → PONG, connected=true`. So the
  interval reconnects the closed client and keeps sending `XCLAIM … 0`. The
  abandoned entry's idle time keeps resetting, and no other worker can reclaim
  it while this process is alive. The live interval and the reopened socket also
  keep the event loop alive, so a worker that expects to exit after `stop()`
  hangs with the job held. Spec Q3 left "send after close" open, and this is the
  case where it matters. · fix: keep a `Map<entryId, Timer>` of lease timers and
  clear them all in `stop()` after the wait. Make the command client reject once
  `close()` has been called
  (`let isClosed = false; … if (isClosed) throw new Error('Redis command client is closed.')`).
  Add a test: stop with a handler that never finishes, then advance the clock
  past `reclaimIdleAfterMs` and assert that a second consumer reclaims the
  entry. → fixed in
  packages/durable-job-runtime/src/redis-stream-job-consumer.ts:122 (stop()
  clears the lease timers of abandoned jobs) and
  packages/durable-job-runtime/src/redis-command-client.ts:23 (send after
  close() rejects) (test:
  packages/durable-job-runtime/src/redis-stream-job-consumer.review.test.ts::a
  job abandoned by stop() stops renewing its lease, so another worker can
  reclaim it;
  packages/durable-job-runtime/src/redis-command-client.review.test.ts::a
  command sent after close() is rejected without reconnecting)

- **F4 · major · correctness**
  `packages/durable-job-runtime/src/redis-stream-job-consumer.ts:217`, `:394` —
  intent: a stop while a retry waits for `availableAt` leaves the entry for
  reclaim (E19), and a reclaimed entry counts as one failed attempt (R11). ·
  failure: together these two rules spend an attempt that never ran. Example
  with `maxAttempts = 3`: attempt 3 is waiting out its 30 s delay when a deploy
  calls `stop()`. The entry stays pending. A new worker's reclaimer picks it up,
  `handleFailedAttempt` sees `attempt >= maxAttempts`, and the job is
  dead-lettered with "The worker processing this job stopped before finishing
  it." The handler never ran attempt 3. Every routine deploy during a retry wait
  costs a job one attempt. · fix: when `waitUntilJobIsAvailable` returns
  `false`, hand the entry back instead of leaving it pending: `XADD` the
  envelope unchanged (same `attempt` and `availableAt`), then
  `acknowledgeAndDeleteEntry`. Extend TP25 to assert one stream entry with the
  same attempt and an empty pending list. Record the choice as an answer to a
  spec open question. → not fixed: dropped by lead verification (E19 and R11
  require this behaviour; it needs a spec amendment)

- **F5 · major · tests**
  `packages/durable-job-runtime/src/__tests__/redis-availability.ts:8-17` —
  intent: skip the real-Redis tests only when Redis is unreachable. · failure:
  the helper sends `PING` on a client built with `enableOfflineQueue: false`
  that has not connected yet. Probe against a live Redis:
  `ERR Connection is closed and offline queue is disabled`. So
  `isRedisReachable()` is always `false`, and TP01 (real), TP20, TP23, TP28 and
  TP30 skip even when Redis runs, including in CI. R16 has no test that runs
  in-tree, which is how F1 went unnoticed. · fix: inside the 500 ms race,
  `await client.connect()` before `client.send('PING', [])` (probe: `PONG`), and
  keep `autoReconnect: false`. Then rerun the integration file against
  `docker compose up -d redis`. → not fixed: frozen test file, needs user
  decision → fixed in
  packages/durable-job-runtime/src/**tests**/redis-availability.ts:27 (second
  pass, helper unfrozen by the user: `connect()` then `PING` inside the 500 ms
  race, `autoReconnect: false`, client always closed in `finally`; optional
  `url` parameter) (test:
  packages/durable-job-runtime/src/**tests**/redis-availability.test.ts::reports
  a Redis that answers PING as reachable and closes its connection; ::reports a
  port with nothing listening as unreachable; ::reports a server that never
  answers as unreachable and leaves no socket open). Against a throwaway
  `redis:7-alpine` on :6390 with `REDIS_URL=redis://localhost:6390`, TP01
  (real), TP20, TP23, TP28 and TP30 ran and passed (69 pass, 0 skip, 5 runs);
  with Redis stopped they skip again (64 pass, 5 skip).

- **F6 · major · repo checks**
  `packages/durable-job-runtime/src/__tests__/redis-availability.ts:4` — intent:
  give the tests a Redis URL. · failure: `repo-checks.sh` prints
  `FAIL env-via-config` for `process.env.REDIS_URL` in new code, and CLAUDE.md §
  Repo checks says new code must print `OK`. · fix: either amend the
  `env-via-config` grep in `.claude/scripts/repo-checks.sh` to exclude
  `__tests__/` and `*.test.ts` in this PR, as CLAUDE.md allows when a rule
  conflicts, or read the URL through a test config module that the check already
  allows. → not fixed: frozen test file, needs user decision → fixed in
  packages/durable-job-runtime/src/**tests**/config.ts:19 (second pass: the env
  read moved into a test config module, the helper re-exports `testRedisUrl`;
  `@repo/service-integrations` cannot be used because it depends on
  `@repo/durable-job-runtime`, and zod is not a dependency of this package, so
  the URL is checked with `new URL()` and a `redis:`/`rediss:` protocol check).
  `repo-checks.sh . 347f6ea` prints OK; repo-checks.sh unchanged.

- **F7 · major · tests**
  `packages/durable-job-runtime/src/redis-stream-job-consumer.test.ts:249`,
  `:321`, `:349`, `:367`, `:393`, `:473`, `:566`, `:586`, `:622`, `:625`;
  `packages/durable-job-runtime/src/__tests__/fake-redis-command-client.ts:278`;
  `packages/durable-job-runtime/src/redis-stream-job-consumer.ts:241` — intent:
  deterministic unit tests with an injected clock and sleep. · failure:
  `.claude/rules/tests.md` says "no wall-clock sleeps". The consumer tests
  depend on real `setTimeout` waits
  (`waitRealMilliseconds(30/40/50/100/200/400)`) and real-time polling in
  `waitUntil`. TP07 passes only if the real 5 ms lease `setInterval` fires
  inside each 40 ms window. TP10, TP11, TP12, TP15, TP24 and TP26 make "nothing
  else happened" assertions after a fixed real pause. These can pass when the
  loop simply had no turn yet, and fail under CI load. The root cause is that
  the lease timer at consumer :241 uses a real `setInterval` and is not
  injected. · fix: drive the lease extension through the injected `sleep`/clock
  (a small loop per job, as in `waitUntilJobIsAvailable`), or inject a timer
  factory. Then replace the fixed pauses with awaiting a consumer-visible
  condition, such as the handler's completion or `stop()` resolving. → partly
  fixed: lease-timer seam `leaseTimers` added in
  packages/durable-job-runtime/src/job-queue-types.ts:56, used at
  packages/durable-job-runtime/src/redis-stream-job-consumer.ts:262 (defaults to
  setInterval/clearInterval; the new review tests use it). Not fixed: the
  wall-clock sleeps in the frozen test file and fake (frozen test file, needs
  user decision) → partly fixed (second pass, fake unfrozen by the user): the
  fake's blocking `XREADGROUP` no longer waits on the wall clock; it yields one
  event-loop turn via `letOtherLoopsRun()` (setImmediate) at
  packages/durable-job-runtime/src/**tests**/fake-redis-command-client.ts:278,
  helper at :421 for new tests. Not fixed: `waitRealMilliseconds` (:430) stays a
  real `setTimeout` wait because the frozen `redis-stream-job-consumer.test.ts`
  imports and calls it, and TP07 "a slow job keeps its lease alive so the
  reclaim loop never takes it" genuinely needs real elapsed time: it does not
  inject `leaseTimers`, so the default real `setInterval` lease timer must fire
  inside each `waitRealMilliseconds(40)` step (probe: with setImmediate turns
  instead, only that test failed, 3 of 3 runs). The fixed real pauses in the
  frozen test's TP09, TP10, TP11, TP12, TP15, TP24, TP25, TP26, TP27 (no
  envelope field) and its `waitUntil` polling remain wall-clock; they need the
  consumer test unfrozen to replace them with consumer-visible conditions.
  Package tests 5 runs green.

- **F8 · minor · correctness**
  `packages/durable-job-runtime/src/redis-stream-job-commands.ts:30-39`;
  `packages/durable-job-runtime/src/redis-stream-job-consumer.ts:280` — intent:
  a worker that lost its lease to the reclaimer must not start a second retry
  chain (E20). · failure: ownership is tested with `XCLAIM … 0 <id> JUSTID`.
  With min-idle 0, that claims the entry from whoever holds it, including the
  reclaimer. Between the reclaimer's `XAUTOCLAIM` and its `XACK` (an `XADD`
  round trip), the original worker's failure path at :280, or its lease timer,
  gets the id back, reports "still owner", and also runs
  `scheduleRetryForFailedJob`. The result is two attempt-N+1 entries. The window
  is narrow and handlers are idempotent, so this is minor. · fix: check the
  owner with `XPENDING <stream> <group> <id> <id> 1` and compare the consumer to
  `workerName` before claiming. If fully atomic behaviour is needed, use one
  `EVAL` that checks the owner, adds the retry and acknowledges. Document the
  remaining window in the file header. → not fixed: minor, not trivial (needs an
  XPENDING owner check or an EVAL script, plus a file-header note); left as
  written

- **F9 · minor · errors**
  `packages/durable-job-runtime/src/job-event-stream.ts:160`, `:166-167` —
  intent: one dedicated subscriber connection per subscription, closed by the
  returned function. · failure: if `subscriber.subscribe` rejects (probe against
  an unreachable host: `Connection timeout reached after 2000ms`), the
  `RedisClient` is never closed, and Bun's auto-reconnect keeps retrying it.
  Each failed SSE subscribe during a Redis outage leaves one such client behind.
  In the returned function, if `unsubscribe` throws on a dropped connection,
  `close()` is skipped. · fix: wrap step 3 in
  `try { … } catch (error) { subscriber.close(); throw error; }`, and use
  `try { await subscriber.unsubscribe(channel); } finally { subscriber.close(); }`.
  → fixed in packages/durable-job-runtime/src/job-event-stream.ts:178 (close
  when subscribe fails) and :189 (close in `finally` after unsubscribe) (test:
  packages/durable-job-runtime/src/job-event-stream.review.test.ts::a subscribe
  that fails closes its dedicated connection; ::stopping closes the connection
  even when unsubscribe fails on a dropped socket)

- **F10 · minor · correctness**
  `packages/durable-job-runtime/src/redis-stream-job-consumer.ts:282`, `:334`,
  `:363`; `packages/durable-job-runtime/src/redis-stream-job-commands.ts:55`;
  `packages/durable-job-runtime/src/job-event-stream.ts:110`, `:153`, `:180`,
  `:205` — intent: the log stages listed in spec 01 § Contracts. · failure: the
  code emits stages the contract does not list: `job.lease_lost`,
  `job.dead_letter_callback_failed`, `ack.failed`, `events.read.invalid_event`,
  `events.subscribe.closed`, `events.subscribe.reconnect_failed`,
  `events.subscribe.listener_failed`. Reclaim-loop failures are logged as
  `read.failed`, so an alert on read failures cannot tell the reclaimer from a
  read loop (its `workerName` field is the only difference). Spec 16's log-based
  reporting will not know about these stages. · fix: add the extra stages to the
  spec's log-stage list (or `decisions.md`), and give reclaim failures their own
  `reclaim.failed` stage. → not fixed: minor, needs a spec or decisions.md
  change (frozen spec); left as written

## Checked and fine

- Spec coverage: R1–R18 are built and TP01–TP30 each have a test with a
  behavioural assertion. `index.ts` exports are untouched, as the out-of-scope
  section requires, and no consumers are wired into services.
- Layers: one helper per Redis command in `redis-stream-job-commands.ts`,
  parsers split into `redis-stream-entry-parsers.ts`. `logPipelineRuntime`
  instead of `logGenerationPipelineEvent` is justified:
  `@repo/service-integrations` depends on `@repo/durable-job-runtime` (config
  package.json:20).
- Security and tenancy: no new entry points. Logs carry ids, counts and error
  messages only, never payloads or the Redis URL. Lock release and extend use
  the owner-checked `EVAL` scripts.
- Data: no schema or migration changes. Dedupe is `SET NX EX`, and `DEL` runs on
  `XADD` failure (R4).
- Blast radius: the existing importers
  (`apps/backend/src/shared/queues/backend-job-queues.ts`,
  `apps/backend/src/shared/events/backend-event-publisher.ts`,
  `apps/code-generation-worker/src/features/events/worker-event-publisher.ts`)
  build clients lazily and wrap `appendEvent` in their publish-safely layer.
  `check-types` passes, and the spec 00 stub assertion was replaced as Q1
  planned.

## Lead verification (2026-11-28)

- **F1 · confirmed** — `job-event-stream.ts:149-151,171-177`: `onconnect`
  re-calls `subscribe(channel, handleMessage)` on the same client; reviewer
  reproduced N+1 deliveries after N reconnects on Redis 7.
- **F2 · confirmed** — `redis-stream-job-consumer.ts:159-160` processes a read
  entry without checking `isStopping`, and `inFlightJobs.add` (`:243`) happens
  only after the retry wait, so `stop()` (`:104`) can see zero in-flight jobs,
  close clients and return while a handler is about to start. Retry wait
  (`:216-227`) checks `isStopping` before the sleep, not after, so it also falls
  through to the handler after `stop()`.
- **F3 · confirmed** — when `stop()` times out with a running job, `leaseTimer`
  (`:241`) keeps firing and `send` (`redis-command-client.ts:20`) reconnects a
  closed client, so the abandoned entry's lease is renewed forever and R12
  "leave for reclaim" fails.
- **F4 · dropped — behaviour is spec-mandated.** E19 says stop during a retry
  wait leaves the entry pending for reclaim, and R11 counts every reclaim as one
  failed attempt. Changing it needs a spec amendment; recorded as open question
  for spec 01, not a code defect.
- **F5 · confirmed — not fixable by fixer.**
  `__tests__/redis-availability.ts:8-17` never connects with offline queue
  disabled, so reachability is always false. The file is in the frozen snapshot
  `tests/01-tests.sha`; fixing it needs an explicit unfreeze decision.
- **F6 · confirmed — not fixable by fixer.** `repo-checks.sh` prints
  `FAIL env-via-config` on the same frozen helper. Fix is either the helper
  change (frozen) or amending the repo check to skip test paths (rule change) —
  user decision.
- **F7 · confirmed — partially fixable.** `.claude/rules/tests.md:13` forbids
  wall-clock sleeps; `fake-redis-command-client.ts:417` `waitRealMilliseconds`
  and the real `setInterval` lease timer violate it. Fixer may inject the lease
  timer (production seam); removing the sleeps from the frozen tests needs the
  unfreeze decision.
- F8–F10 minors stay as written.

## Result

Findings:

- Blocker: F1 confirmed, fixed.
- Major: F2 confirmed, fixed · F3 confirmed, fixed · F4 dropped (spec E19 + R11
  mandate it; open question for spec owner) · F5 confirmed, **open** (frozen
  helper) · F6 confirmed, **open** (frozen helper or repo-check rule change) ·
  F7 confirmed, **partly open** (lease-timer seam added; wall-clock sleeps
  remain in frozen tests/fake).
- Minor: F9 fixed · F8, F10 open as written.

Verify (in worktree, after fixes):

- `bunx turbo run lint --filter='!mobile'`: pass (pipeline-runtime and other Bun
  services have no lint script, so lint does not cover them).
- `bun run format:check`: fail. Every flagged file predates spec 01. The one in
  this package,
  `packages/durable-job-runtime/src/testing/in-memory-job-queue-producer.test.ts`,
  came from spec 00 / base `347f6ea`.
  `prettier --check packages/durable-job-runtime/src docs/learn/01-*.md` flags
  no spec 01 file.
- `bunx turbo run check-types --filter='!mobile'`: pass.
- `bun test`: pass, 198 pass, 5 skip (real-Redis tests; always skip because of
  F5), 0 fail.
- `bunx turbo run build --filter='!mobile'`: pass (build rewrote generated
  `apps/web/next-env.d.ts`; reverted).
- `repo-checks.sh . 347f6ea`: fail, only `env-via-config` in
  `__tests__/redis-availability.ts:4` (F6).
- `guard-paths.sh frozen`: OK.

Ready: no. Two majors are still open (F5, F6) and F7 is only partly fixed. All
three need an explicit decision to unfreeze `__tests__/redis-availability.ts`
and `__tests__/fake-redis-command-client.ts` (and possibly the consumer test),
or to amend the `env-via-config` repo check for test paths.

## Fixer pass 2 (helpers unfrozen by user, 2026-11-28)

The fixer agent stopped on an auth error before writing its notes; the lead
verified its edits and recorded these outcomes.

- **F5 → fixed** in `__tests__/redis-availability.ts`: connects, then sends
  `PING`, inside the 500 ms race; the client is always closed and the timer
  cleared. Test: `__tests__/redis-availability.test.ts` (in-process TCP
  stand-in: answers / silent / unreachable). The 5 real-Redis tests (TP01 real,
  TP20, TP23, TP28, TP30) now **run and pass** against local Redis on :6379, and
  still skip when Redis is unreachable (checked with
  `REDIS_URL=redis://localhost:6399`: 64 pass, 5 skip).
- **F6 → fixed**: the env read moved to `__tests__/config.ts` (validated
  `redis://`/`rediss://` URL), the package's single config module.
  `@repo/service-integrations` cannot be used because it depends on
  `@repo/durable-job-runtime`. `repo-checks.sh` prints `OK`.
- **F7 → partly fixed**: the fake's blocking `XREADGROUP` no longer waits on the
  wall clock, and the new `letOtherLoopsRun()` (`setImmediate`) replaces real
  pauses for new tests. `waitRealMilliseconds` is kept, documented as only for
  the frozen `redis-stream-job-consumer.test.ts`: its TP07 needs real time to
  pass so the default `setInterval` lease timer fires. Removing those last
  sleeps means editing that frozen test, which was not unfrozen. Now a minor,
  since the production seam exists and the fake is deterministic.

`tests/01-tests.sha` re-snapshotted for the two helpers only; previous copy in
the session scratchpad.

## Result (final)

Findings: blocker F1 fixed · majors F2, F3, F5, F6 fixed, F4 dropped
(spec-mandated; open question), F7 partly fixed, downgraded to minor (remaining
sleeps live in a frozen test) · minors F9 fixed, F8 and F10 open.

Verify (in worktree):

- `bunx turbo run lint --filter='!mobile'`: pass (Bun services have no lint
  script; not covered).
- `bun run format:check`: fail, files from before spec 01 only.
  `prettier --check packages/durable-job-runtime/src docs/learn/01-*.md` flags
  only `testing/in-memory-job-queue-producer.test.ts`, which is in base
  `347f6ea`.
- `bunx turbo run check-types --filter='!mobile'`: pass.
- `bun test`: pass, 206 pass, 0 skip, 0 fail (local Redis up).
  `bun test packages/durable-job-runtime` 5 consecutive runs: 69 pass each.
- `bunx turbo run build --filter='!mobile'`: pass (regenerated
  `apps/web/next-env.d.ts` reverted).
- `repo-checks.sh . 347f6ea`: OK.
- `guard-paths.sh frozen` (re-snapshotted helpers): OK.

Ready: yes. Zero blockers and zero majors open. The PR body should list: F4 open
question (spec E19/R11), F7 remaining sleeps in the frozen consumer test, minors
F8 and F10, and the format:check failures from before spec 01.
