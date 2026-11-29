# Review 14 — Security, limits and readiness

Base 347f6ea · files 19 (9 modified, 10 added) · tier deep

Ran in the worktree: owned tests
`bun test packages/service-integrations/src/env packages/service-integrations/src/plans apps/backend/src/modules/limits apps/backend/src/modules/health`
→ 43 pass / 0 fail (TP15 skips because Postgres is down).
`bunx turbo run check-types --filter=@repo/service-integrations --filter=backend`
→ pass. `bash .claude/scripts/repo-checks.sh` → `OK`.

## Findings

- **F1 · major · data**
  `apps/backend/src/modules/limits/services/fixed-window-rate-limiter.service.ts:93-96`
  - status: confirmed (lead) — line 93 gates EXPIRE on `count === 1` only;
    window-keyed name means an orphaned key is never reused or expired. Q5
    default absent, no decisions.md entry.
  - intent: every counter key gets a TTL so old windows clean themselves up.
    Spec 14 Q5 default: "send `EXPIRE` whenever `count === 1` or `TTL` is `-1`".
  - failure: `INCR` returns 1, then the connection drops before `EXPIRE`. The
    catch at line 98 resets the client and rethrows, so the request fails open.
    The next request in the same window gets `INCR` → 2, and `count === 1` is
    false, so `EXPIRE` is never sent for that key. The key name contains
    `windowStartSeconds` and is never reused, so it stays in Redis forever. Each
    blip at a window's first request leaves one key behind per subject and rule,
    and nothing ever removes them. The Q5 default was not built, and
    decisions.md does not log that it was skipped.
  - fix: after `INCR`, when `count === 1`, send `EXPIRE`; otherwise send `TTL`
    and, if it returns `-1`, send `EXPIRE`. A cheaper option is one
    `SET key 0 EX <window+5> NX` before `INCR`. Either way, log the skip in
    decisions.md if you keep the current code.
  - fix: done —
    `apps/backend/src/modules/limits/services/fixed-window-rate-limiter.service.ts`,
    `docs/learn/14-secrets-rate-limits-and-readiness.md`. Counter takes an
    injectable `createCommandClient`; EXPIRE when `count === 1` or `TTL` returns
    `-1` (Q5 default). → fixed in
    apps/backend/src/modules/limits/services/fixed-window-rate-limiter.service.ts:106
    (test:
    apps/backend/src/modules/limits/services/redis-increment-window-counter.test.ts::a
    key left without a TTL by a dropped EXPIRE gets one on the next request in
    the window)

- **F2 · major · errors**
  `apps/backend/src/modules/limits/services/user-generation-quota.service.ts:19`
  - status: confirmed (lead) — line 19 `catch {}` discards the cause with no
    log.
  - intent: raw drizzle/pg errors are wrapped in `ServiceUnavailableError` so
    they do not leak to the client.
  - failure: `catch {}` drops the cause completely. If the `turn` relation is
    missing, the pool is exhausted or the query times out, the user gets 503
    "Could not check your running generations" and nothing is logged with the
    userId or the pg message. Operators have nothing to diagnose from. The repo
    rule says services do the logging, and the reviewer checklist says no
    swallowed errors.
  - fix:
    `catch (error) { logGenerationPipelineEvent('error', 'backend.quota.count_failed', { userId, error: error instanceof Error ? error.message : String(error) }); throw new ServiceUnavailableError(...) }`.
    Keep the response message as it is.
  - fix: done —
    `apps/backend/src/modules/limits/services/user-generation-quota.service.ts`
    (optional injected `log`, default `logGenerationPipelineEvent`; response
    message unchanged). → fixed in
    apps/backend/src/modules/limits/services/user-generation-quota.service.ts:27
    (test:
    apps/backend/src/modules/limits/services/user-generation-quota.logging.test.ts::a
    failing count logs the user id and the database message, then answers 503)

- **F3 · major · tests**
  `apps/backend/src/modules/limits/middleware/rate-limit.middleware.ts:21-50`
  - status: confirmed (lead) — no test references
    `readSessionUserIdWithinTimeout`/`readSessionUserIdOrNull`; timeout is a
    module constant with no seam.
  - intent: logged deviation. The production session lookup is capped at
    `SESSION_LOOKUP_TIMEOUT_MS = 1_000`, after which the request is counted by
    IP. `readSessionUserIdOrNull` maps `getAuthSession` errors to `null`.
  - failure: no test covers either function. Nothing would catch it if the race
    were lost, the timer were not cleared, or `session.user.id` were read from
    the wrong path. The 1 s value is a hard-coded constant with no seam.
    Definition of done says "every added or changed behaviour has a test that
    fails without the change".
  - fix: make the timeout an injected value. Either
    `createRateLimitMiddlewareFactory({ ..., sessionLookupTimeoutMs })`, or
    export `createSessionUserIdReader({ getAuthSession, timeoutMs })`. Then add
    tests: a never-resolving `getAuthSession` with a 20 ms cap gives
    `ip:<address>`; a session `{ user: { id: 'u1' } }` gives `user:u1`; a
    throwing lookup gives `null`.
  - fix: done —
    `apps/backend/src/modules/limits/middleware/rate-limit.middleware.ts`.
    Exports `createSessionUserIdReader({ getAuthSession?, timeoutMs?, log? })`
    and `SESSION_LOOKUP_TIMEOUT_MS` (1_000 default kept). → fixed in
    apps/backend/src/modules/limits/middleware/rate-limit.middleware.ts:37
    (test:
    apps/backend/src/modules/limits/middleware/session-user-id-reader.test.ts::a
    session lookup that never answers is cut off and the request is counted by
    IP; ::a throwing session lookup answers null and logs the failure; ::a
    signed-in session is counted by user id)

- **F4 · minor · correctness**
  `apps/backend/src/modules/health/services/readiness.service.ts:63-73`
  - intent: Redis `PING` on a short-lived connection, closed whatever the
    answer.
  - failure: `client.close()` sits in a `finally` that only runs after `send`
    settles. When `send` hangs (for example Redis black-holed by the network),
    `checkWithTimeout` returns `'down'` after 2 s but the client stays open.
    Every later probe opens another one, so sockets pile up for as long as the
    hang lasts. The production database ping at line 59 has the same shape and
    keeps a pool slot busy per hung probe.
  - fix: reuse one lazily created client the way
    `createRedisIncrementWindowCounter` does, and drop it on error. Or let
    `checkWithTimeout` accept a cleanup callback that closes the client when the
    timer wins.
  - fix: done — `apps/backend/src/modules/health/services/readiness.service.ts`.
    Checks receive an `AbortSignal` aborted when the timer wins; new
    `createRedisPing(createClient)` closes its client on abort. The database
    ping is unchanged (pool query not cancellable here). → fixed in
    apps/backend/src/modules/health/services/readiness.service.ts:101 (test:
    apps/backend/src/modules/health/services/readiness.cleanup.test.ts::a Redis
    ping that hangs past the timeout closes its connection)

- **F5 · minor · correctness**
  `packages/service-integrations/src/env/required-secrets.ts:78`
  - intent: R2. Unknown service names throw `UnknownServiceNameError`.
  - failure: `normalized in REQUIRED_SECRETS_BY_SERVICE` checks the prototype
    chain. Verified: `assertRequiredSecretsArePresent('constructor')` and
    `('__proto__')` throw `TypeError: {} is not iterable` from the `for…of` in
    `findProblemSecretNames`, not `UnknownServiceNameError`. Line 81,
    `SERVICE_NAME_ALIASES[normalized]`, has the same exposure.
  - fix: `Object.hasOwn(REQUIRED_SECRETS_BY_SERVICE, normalized)` and
    `Object.hasOwn(SERVICE_NAME_ALIASES, normalized) ? SERVICE_NAME_ALIASES[normalized] : null`.
  - fix: done — `packages/service-integrations/src/env/required-secrets.ts`
    (`Object.hasOwn` for both lookups). → fixed in
    packages/service-integrations/src/env/required-secrets.ts:79 (test:
    packages/service-integrations/src/env/required-secrets.prototype-names.test.ts::"constructor"
    is an unknown service name; ::"**proto**" is an unknown service name)

- **F6 · minor · errors**
  `apps/backend/src/modules/health/services/readiness.service.ts:31`;
  `apps/backend/src/modules/limits/middleware/rate-limit.middleware.ts:33,59`
  - intent: readiness never throws, and session failures fall back to counting
    by IP.
  - failure: the rejection reason is discarded with no log in all three places.
    A 503 from `/health/ready` saying `database=down` never shows whether it was
    a timeout, `ECONNREFUSED` or missing `DATABASE_URL`. A broken auth backend
    silently turns every signed-in user into an IP subject (one shared bucket
    behind the load balancer, Q7) with no trace.
  - fix: log one warn with the error message (never the value of a secret):
    `backend.health.dependency_down` with `{ dependency, error }`, and
    `backend.ratelimit.session_lookup_failed`.
  - fix: done — `apps/backend/src/modules/health/services/readiness.service.ts`
    (`backend.health.dependency_down` with `{ dependency, error }` for errors
    and timeouts),
    `apps/backend/src/modules/limits/middleware/rate-limit.middleware.ts`
    (`backend.ratelimit.session_lookup_failed`,
    `backend.ratelimit.session_lookup_timed_out`, plus the factory catch). →
    fixed in apps/backend/src/modules/health/services/readiness.service.ts:52
    (test: apps/backend/src/modules/health/services/readiness.cleanup.test.ts::a
    failing dependency logs its name and the error message; ::a dependency that
    times out logs a timeout reason;
    apps/backend/src/modules/limits/middleware/session-user-id-reader.test.ts::a
    throwing session lookup answers null and logs the failure)

- **F7 · minor · repo rule** `apps/web/next-env.d.ts:3`
  - intent: generated files are never hand-edited and change only through their
    generator.
  - failure: running `next build` during verify changed the import from
    `./.next/dev/types/routes.d.ts` to `./.next/types/routes.d.ts`. This change
    is not part of spec 14 and touches no owned file. It will flip back on the
    next `next dev` and adds noise to the PR.
  - fix: `git -C <wt> checkout 347f6ea -- apps/web/next-env.d.ts` before
    committing.
  - fix: done — `apps/web/next-env.d.ts` reverted via
    `git checkout 347f6ea -- apps/web/next-env.d.ts`.

- **F8 · minor · tests**
  `apps/backend/src/modules/health/services/readiness.service.test.ts:26-30`
  - intent: TP16. A hung database check is reported down after the timeout.
  - failure: the test waits on a real 20 ms `setTimeout` and asserts wall-clock
    time with `Date.now()`. `.claude/rules/tests.md` says "no wall-clock sleeps;
    inject time". Under the load-average-70 conditions noted in decisions.md,
    the `< 1_000` ms assertion can flake.
  - fix: drop the `Date.now()` bound. The `{ database: 'down' }` result already
    proves the timer won. Or inject a timer factory into
    `createReadinessChecker`.
  - fix: skipped — would edit frozen test file `readiness.service.test.ts`
    (14-tests.sha); left as written per lead.

- **F9 · minor · tests**
  `apps/backend/src/modules/limits/repositories/active-generations.repository.integration.test.ts:84-91`
  - intent: TP15. The legacy count covers `queued`/`assigned`/`running` rows
    without a turn.
  - failure: the seed has no legacy row with `status = 'assigned'`. If
    `'assigned'` were dropped from `ACTIVE_LEGACY_CODE_GENERATION_STATUSES`
    (repository line 8), the test would still pass. The test was also never run
    (Docker down), so the SQL and seed inserts are unproven.
  - fix: add an `assigned` legacy row without a turn and expect 3. Run with
    `docker compose up -d postgres && bun test apps/backend/src/modules/limits`
    before merge.
  - fix: skipped — would edit frozen test file
    `active-generations.repository.integration.test.ts` (14-tests.sha); left as
    written per lead.

- **F10 · minor · layers**
  `apps/backend/src/modules/limits/services/fixed-window-rate-limiter.service.test.ts:10-30`,
  `apps/backend/src/modules/limits/middleware/rate-limit.middleware.test.ts:13-29`
  - intent: spec Change 11, one shared `fake-window-counter.ts`.
  - failure: two hand-copied fakes that have already diverged
    (`failNextIncrementWith` vs `failEveryIncrement`). The skip is logged in
    decisions.md, but the reason given ("dead code") only holds because neither
    test imports the helper.
  - fix: move the fake to `limits/__fixtures__/fake-window-counter.ts` (the path
    the TDD guard accepts, as spec 11 did) and import it from both tests. Or
    amend spec 14 Change 11.
  - fix: skipped — would edit frozen test files (14-tests.sha); left as written
    per lead.

## Checked and fine

- Spec coverage: R1–R11 are all built. Every TP row TP01–TP24 has a test in the
  named file that asserts outcomes. The wiring of
  `plans.create`/`plans.approve`/`codegen.restore` and the quota call belong to
  specs 11/13, not 14. Nothing out of scope was built.
- Security and tenancy: errors and warnings carry variable names only, never
  values. The production getters skip blank and default values. The repository
  filters both counts by `userId`. `/health/ready` exposes only ok/down.
- Blast radius: all five entrypoints use names in the table. Every
  `get*StreamTokenSecret` caller in `plans/index.ts` still type-checks with the
  new optional `environment` parameter. The `verify*` throw in a misconfigured
  production is accepted per Q4. The error handler sets `Retry-After` from
  `TooManyRequestsError`.
- Repo checks: `bash .claude/scripts/repo-checks.sh <wt> 347f6ea` printed `OK`.

## Result

Findings (lead-verified majors; minors as written):

| id  | severity | status                                                                                                               |
| --- | -------- | -------------------------------------------------------------------------------------------------------------------- |
| F1  | major    | confirmed · fixed (TTL `-1` repair + injectable client; `redis-increment-window-counter.test.ts`)                    |
| F2  | major    | confirmed · fixed (`backend.quota.count_failed` log; `user-generation-quota.logging.test.ts`)                        |
| F3  | major    | confirmed · fixed (`createSessionUserIdReader`, injectable timeout; `session-user-id-reader.test.ts`)                |
| F4  | minor    | fixed (abort-signal close in `createRedisPing`; DB ping still can't cancel its pool query)                           |
| F5  | minor    | fixed (`Object.hasOwn`; `required-secrets.prototype-names.test.ts`)                                                  |
| F6  | minor    | fixed (readiness + session-lookup warn logs)                                                                         |
| F7  | minor    | fixed (`apps/web/next-env.d.ts` reverted to 347f6ea; check-types/build regenerate it, so revert again before commit) |
| F8  | minor    | open (frozen test file)                                                                                              |
| F9  | minor    | open (frozen test file)                                                                                              |
| F10 | minor    | open (frozen test files)                                                                                             |

Lead note: F1's fix costs one extra `TTL` round trip per non-first request in a
window, which the Q5 default accepts. Lead also ran `prettier --write` on
`docs/learn/14-secrets-rate-limits-and-readiness.md` (the fixer's edit had left
it unformatted). This was a formatting change only.

Verify (worktree 14, after fixes):

- `bunx turbo run lint --filter='!mobile'` → pass (Bun services and
  `packages/service-integrations` have no lint script; not covered)
- `bun run format:check` → fail (47 files pre-existing at base / other specs;
  every spec-14 changed or added file passes `prettier --check`)
- `bunx turbo run check-types --filter='!mobile'` → pass (19/19)
- `bun test` → fail (198 pass, 2 fail: `codeGeneration dependencies > TP20`
  timeout and `migrations against Postgres > TP05`, both in spec-00 files spec
  14 does not touch, failing before this spec too)
- `bunx turbo run build --filter='!mobile'` → pass (6/6)
- TP15 `active-generations.repository.integration.test.ts` → pass against local
  Postgres (1/1)
- `repo-checks.sh <wt> 347f6ea` → OK
- `guard-paths.sh frozen … 14-tests.sha` → OK
- mobile checks → not run (no mobile change); `bunx knip` → not run (report
  only)

Ready: yes — 0 blockers, 0 majors open (3 minors open: F8–F10).
