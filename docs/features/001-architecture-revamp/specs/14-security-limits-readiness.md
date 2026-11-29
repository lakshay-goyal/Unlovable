# Spec 14 — Security, limits and readiness

Feature: 001-architecture-revamp · Task: T14 · Tier: deep · P: P6,P7 · Depends:
T00

## Problem

Three gaps from `docs/architecture-revamp.html` § Edge cases are still open
after spec 00:

1. **Public fallback secrets.** If `CODEGEN_STREAM_TOKEN_SECRET`,
   `PLAN_STREAM_TOKEN_SECRET` and `BETTER_AUTH_SECRET` are all missing, tokens
   are signed with the strings in
   `packages/service-integrations/src/constants/auth.ts:23-24`, which are public
   in the repo. Spec 00 moved the lookup into
   `packages/service-integrations/src/plans/stream-token-secrets.ts` (copied
   from `packages/service-integrations/src/plans/index.ts:66-83`) and wired a
   no-op `assertRequiredSecretsArePresent` into every entrypoint, but nothing
   fails yet. Anyone could mint a stream token (read another user's code) or a
   sandbox control token.
2. **No rate limits or quotas.** `apps/backend/src/server.ts:75-86` has no
   limiter; one user can queue unlimited plans, generations, edits and
   sandboxes. Spec 00 registered `rateLimitRequests(ruleName)` and
   `assertUserCanStartAnotherGeneration(userId)` as pass-through stubs in
   `apps/backend/src/modules/limits/`.
3. **Liveness only.**
   `apps/backend/src/modules/health/controllers/health.controller.ts:5-7`
   answers `ok` even when Postgres or Redis is down, so Docker and the load
   balancer route traffic to a broken backend.

When this task is done: production services refuse to boot with missing or
public secrets (names listed, values never printed); every write route is rate
limited per user (or per IP); a user cannot run more than
`MAX_ACTIVE_GENERATIONS_PER_USER` generations at once; `GET /health/ready`
answers 503 when the database or Redis is unreachable.

## Requirements

- **R1** (P7) When `NODE_ENV` is `production` and
  `assertRequiredSecretsArePresent(serviceName)` runs, the config package shall
  throw `MissingRequiredSecretsError` listing the names (never the values) of
  every required variable for that service that is missing, empty, shorter than
  32 characters (token secrets only) or equal to a public development default.
- **R2** (P7) If `assertRequiredSecretsArePresent` is called with a service name
  that is not in the required-secrets table, then the config package shall throw
  `UnknownServiceNameError` naming the service, in every environment.
- **R3** (P7) While `NODE_ENV` is not `production`,
  `assertRequiredSecretsArePresent` shall log one warning
  `config.secrets.missing_in_development` listing the missing names and return
  without throwing.
- **R4** (P7) While `NODE_ENV` is `production`, `getPlanStreamTokenSecret` and
  `getCodegenStreamTokenSecret` shall never return a public development default;
  when no configured secret exists they shall throw
  `MissingRequiredSecretsError`.
- **R5** (P7) While `NODE_ENV` is not `production`, the stream-token secret
  getters shall keep today's fallback order exactly (override → specific secret
  → plan secret → `BETTER_AUTH_SECRET` → development default).
- **R6** (P6) When a request reaches `rateLimitRequests(ruleName)`, the backend
  shall count it in a fixed window for the rule's subject (session user id when
  signed in, otherwise the request IP) and call the next handler while the count
  is at most the rule's limit.
- **R7** (P6) If the count for the current window exceeds the rule's limit, then
  the backend shall answer `429` through `TooManyRequestsError` with
  `retryAfterSeconds` equal to the whole seconds left in the window (minimum 1).
- **R8** (P6) If Redis is unreachable while counting, then the backend shall log
  `backend.ratelimit.redis_unavailable` and let the request through (fail open).
- **R9** (P6) When `assertUserCanStartAnotherGeneration(userId)` runs and the
  user already has `MAX_ACTIVE_GENERATIONS_PER_USER` or more active generations
  (turns `queued`/`running`, plus legacy `code_generation` rows without a turn
  in `queued`/`assigned`/`running`), the backend shall throw
  `TooManyRequestsError('You already have <n> generations running. Wait for one to finish.', 30)`;
  otherwise it shall resolve.
- **R10** (P6) When `GET /health/ready` is called, the backend shall check
  Postgres (`SELECT 1`) and Redis (`PING`), each bounded by a 2-second timeout,
  and answer `200 { database: 'ok', redis: 'ok' }` when both pass, or `503` with
  `'down'` for each failing part.
- **R11** (P6) The backend shall keep `GET /health` as a liveness probe that
  never touches Postgres or Redis.

## Decisions

- **Fixed-window counter, not a token bucket.** `INCR` + `EXPIRE` is two
  commands a beginner can follow; the small burst allowed at a window edge is
  acceptable for these limits — P13, `coding-style.md` § 9.
- **Fail open on Redis errors.** If Redis is down the queues are down too, so
  the request will fail at enqueue with a clear 503 anyway; blocking every
  read/heartbeat because the limiter cannot count would turn a Redis blip into a
  full outage. Trade-off documented in the learning note — P6.
- **Subject = user id when signed in, else IP.** Most limited routes are
  authenticated; IP fallback protects anonymous abuse of the same routes before
  the controller rejects them. The session is read once in the middleware via
  the injected `readSession` (default `getAuthSession`) —
  `apps/backend/src/utils/auth-session.ts:6-8`.
- **Rule table is a constant in an owned file**, not env — workflow "Wave-1
  rules" (no new env vars). `MAX_ACTIVE_GENERATIONS_PER_USER` already exists
  (`env.maxActiveGenerationsPerUser`, spec 00 § I).
- **Only three token secrets get the length / not-default check.** API keys
  (`E2B_API_KEY`, `OPENROUTER_API_KEY`) and `DATABASE_URL` only need to be
  present; their format belongs to their provider.
- **Unknown service name always throws**, even in development, because it is a
  programming mistake in an entrypoint, not a configuration problem.
- **Readiness uses `Promise.race` with a timer**, the same pattern as
  `packages/service-integrations/src/redis/index.ts:32-53` (`withTimeout`).
- **Readiness lives in the health module** (owned); Docker/compose switching
  their healthcheck to `/health/ready` is spec 99.

## Contracts

Shapes this spec introduces. Shared signatures
(`assertRequiredSecretsArePresent`, `rateLimitRequests`, `RateLimitRuleName`,
`assertUserCanStartAnotherGeneration`, `TooManyRequestsError`,
`buildRateLimitKey`, `createRedisCommandClient`) are fixed by spec 00 § C, § E,
§ I, § L.

```ts
// packages/service-integrations/src/env/required-secrets.ts
export type RequiredSecretsServiceName =
  | 'backend'
  | 'codegeneration'
  | 'plangeneration'
  | 'codegen-orchestrator'
  | 'plan-orchestrator';

export const REQUIRED_SECRETS_BY_SERVICE: Record<
  RequiredSecretsServiceName,
  readonly string[]
> = {
  backend: [
    'BETTER_AUTH_SECRET',
    'PLAN_STREAM_TOKEN_SECRET',
    'CODEGEN_STREAM_TOKEN_SECRET',
  ],
  codegeneration: [
    'CODEGEN_STREAM_TOKEN_SECRET',
    'E2B_API_KEY',
    'OPENROUTER_API_KEY',
    'DATABASE_URL',
  ],
  plangeneration: ['OPENROUTER_API_KEY', 'DATABASE_URL'],
  'codegen-orchestrator': ['CODEGEN_STREAM_TOKEN_SECRET'],
  'plan-orchestrator': ['PLAN_STREAM_TOKEN_SECRET'],
};
export const TOKEN_SECRET_NAMES = [
  'BETTER_AUTH_SECRET',
  'PLAN_STREAM_TOKEN_SECRET',
  'CODEGEN_STREAM_TOKEN_SECRET',
] as const;
export const MINIMUM_TOKEN_SECRET_LENGTH = 32;

export class MissingRequiredSecretsError extends Error {
  constructor(
    public readonly serviceName: string,
    public readonly problemVariableNames: string[]
  ) {
    super(
      `The ${serviceName} service cannot start in production. Set these environment variables to strong, private values: ${problemVariableNames.join(', ')}.`
    );
    this.name = 'MissingRequiredSecretsError';
  }
}
export class UnknownServiceNameError extends Error {
  // message: `assertRequiredSecretsArePresent was called with an unknown service name "<name>". Known names: backend, codegeneration, plangeneration, codegen-orchestrator, plan-orchestrator.`
}

/** Pure helper, used by the assertion and by tests. Returns names only. */
export function findProblemSecretNames(input: {
  serviceName: RequiredSecretsServiceName;
  environment: Record<string, string | undefined>;
}): string[];

export function assertRequiredSecretsArePresent(
  serviceName: string,
  environment: Record<string, string | undefined> = process.env,
  warn: (message: string) => void = console.warn
): void;
```

The entrypoint names spec 00 wires are `'backend'`, `'codegeneration'`,
`'plangeneration'`, `'codegen-orchestrator'`, `'plan-orchestrator'`; if spec 00
used a different spelling for an orchestrator, accept it as an alias in
`normalizeServiceName` (see Open questions Q1).

```ts
// packages/service-integrations/src/plans/stream-token-secrets.ts (signatures from spec 00 § L, behaviour changed in production)
export function getPlanStreamTokenSecret(
  override?: string,
  environment = process.env
): string;
export function getCodegenStreamTokenSecret(
  override?: string,
  environment = process.env
): string;
```

```ts
// apps/backend/src/modules/limits/rate-limit-rules.ts (new)
export type RateLimitRule = { maximumRequests: number; windowSeconds: number };
export const RATE_LIMIT_RULES: Record<RateLimitRuleName, RateLimitRule> = {
  'plans.create': { maximumRequests: 10, windowSeconds: 60 },
  'plans.approve': { maximumRequests: 10, windowSeconds: 60 },
  'turns.create': { maximumRequests: 6, windowSeconds: 60 },
  'revisions.revert': { maximumRequests: 10, windowSeconds: 60 },
  'preview.ensure': { maximumRequests: 20, windowSeconds: 60 },
  'preview.heartbeat': { maximumRequests: 12, windowSeconds: 60 }, // 2/min normal, room for several tabs
  'codegen.restore': { maximumRequests: 10, windowSeconds: 60 },
};

// apps/backend/src/modules/limits/services/fixed-window-rate-limiter.service.ts (new)
export type IncrementWindowCounter = (input: {
  counterKey: string;
  windowSeconds: number;
}) => Promise<number>;
export type RateLimitDecision =
  | { outcome: 'allowed'; currentCount: number }
  | { outcome: 'blocked'; currentCount: number; retryAfterSeconds: number }
  | { outcome: 'skipped_because_redis_is_unavailable' };
export class FixedWindowRateLimiter {
  constructor(dependencies: {
    incrementWindowCounter: IncrementWindowCounter;
    clock: Clock;
    log: PipelineLogger;
  });
  checkRequest(input: {
    ruleName: RateLimitRuleName;
    subject: string;
  }): Promise<RateLimitDecision>;
}
export function createRedisIncrementWindowCounter(
  redisUrl: string
): IncrementWindowCounter;

// apps/backend/src/modules/limits/middleware/rate-limit.middleware.ts (replaces stub; spec 00 signature kept)
export function rateLimitRequests(ruleName: RateLimitRuleName): RequestHandler;
export function createRateLimitMiddlewareFactory(dependencies: {
  rateLimiter: FixedWindowRateLimiter;
  readSessionUserId(request: Request): Promise<string | null>;
}): (ruleName: RateLimitRuleName) => RequestHandler;

// apps/backend/src/modules/limits/repositories/active-generations.repository.ts (new)
export interface ActiveGenerationsRepository {
  countActiveGenerationsForUser(userId: string): Promise<number>;
}
export class PostgresActiveGenerationsRepository implements ActiveGenerationsRepository {
  constructor(database = db);
}

// apps/backend/src/modules/limits/services/user-generation-quota.service.ts (replaces stub)
export async function assertUserCanStartAnotherGeneration(
  userId: string
): Promise<void>; // spec 00 signature
export function createUserGenerationQuotaChecker(dependencies: {
  activeGenerationsRepository: ActiveGenerationsRepository;
  maximumActiveGenerationsPerUser: number;
}): (userId: string) => Promise<void>;
```

```sql
-- countActiveGenerationsForUser (two counts added together; drizzle select with count())
SELECT count(*) FROM turn WHERE user_id = $1 AND status IN ('queued', 'running');           -- uses turn_user_status_idx
SELECT count(*) FROM code_generation
 WHERE user_id = $1 AND turn_id IS NULL AND status IN ('queued', 'assigned', 'running');   -- uses code_generation_user_created_idx
```

```ts
// apps/backend/src/modules/health/services/readiness.service.ts (new)
export type DependencyHealth = 'ok' | 'down';
export type ReadinessReport = {
  database: DependencyHealth;
  redis: DependencyHealth;
};
export const READINESS_CHECK_TIMEOUT_MS = 2_000;
export function createReadinessChecker(dependencies: {
  pingDatabase(): Promise<void>; // production: db.execute(sql`select 1`)
  pingRedis(): Promise<void>; // production: createRedisCommandClient(env.redisUrl).send('PING', [])
  timeoutMs?: number;
}): () => Promise<ReadinessReport>;

// HTTP: GET /health/ready
// 200 { success: true, data: { database: 'ok', redis: 'ok' }, message: 'Backend is ready.' }
// 503 { success: false, statusCode: 503, message: 'Backend is not ready: database=down, redis=ok.', data: { database: 'down', redis: 'ok' } }
```

## Changes

Build order. (new) = new file.

1. `packages/service-integrations/src/env/required-secrets.ts` — replace the
   stub with the table, `findProblemSecretNames`, both error classes and
   `assertRequiredSecretsArePresent` (Contracts). Algorithm of
   `findProblemSecretNames`:
   - Step 1: read the list for the service.
   - Step 2: for each name, `value = environment[name]?.trim() ?? ''`; empty →
     problem.
   - Step 3: if the name is in `TOKEN_SECRET_NAMES` and
     (`value.length < MINIMUM_TOKEN_SECRET_LENGTH` or the value equals
     `DEFAULT_STREAM_TOKEN_SECRET` or `DEFAULT_CODEGEN_STREAM_SECRET` from
     `../constants/auth`) → problem.
   - Step 4: return the problem names in table order.
     `assertRequiredSecretsArePresent`: normalise the name (trim, lowercase) →
     unknown → `UnknownServiceNameError`; compute problems; none → return;
     production → throw `MissingRequiredSecretsError`; otherwise call `warn`
     once with `config.secrets.missing_in_development: <names>` and return.
     Never log a value.
2. `packages/service-integrations/src/env/required-secrets.test.ts` (new).
3. `packages/service-integrations/src/plans/stream-token-secrets.ts` — add an
   `environment` parameter (default `process.env`) to both getters. Keep the
   existing order. Before returning a `DEFAULT_*` constant, check
   `environment.NODE_ENV === 'production'` → throw
   `new MissingRequiredSecretsError('stream-token', ['PLAN_STREAM_TOKEN_SECRET'])`
   (plan getter) or `['CODEGEN_STREAM_TOKEN_SECRET']` (codegen getter). One
   small named function per getter, e.g.
   `throwIfProductionWouldUseDevelopmentDefault`. Import the error from
   `../env/required-secrets`.
4. `packages/service-integrations/src/plans/stream-token-secrets.test.ts` — spec
   00 created this file; this spec adds production cases (the file is owned by
   spec 14 per `workflow.md`; if spec 00 placed the test elsewhere, add
   `stream-token-secrets.production.test.ts` (new) instead).
5. `packages/service-integrations/src/constants/auth.ts` — add the comment
   `// Development only. assertRequiredSecretsArePresent rejects these values in production (spec 14).`
   above `DEFAULT_STREAM_TOKEN_SECRET` / `DEFAULT_CODEGEN_STREAM_SECRET`. No
   value change (development keeps working).
6. `apps/backend/src/modules/limits/rate-limit-rules.ts` (new) — the rule table.
7. `apps/backend/src/modules/limits/services/fixed-window-rate-limiter.service.ts`
   (new) — `FixedWindowRateLimiter.checkRequest`:
   - Step 1: `rule = RATE_LIMIT_RULES[ruleName]`.
   - Step 2: `nowSeconds = Math.floor(clock.now().getTime() / 1000)`;
     `windowStartSeconds = nowSeconds - (nowSeconds % rule.windowSeconds)`.
   - Step 3:
     `counterKey = buildRateLimitKey(ruleName, subject, windowStartSeconds)`.
   - Step 4:
     `try { count = await incrementWindowCounter({ counterKey, windowSeconds: rule.windowSeconds }) } catch (error) { log('warn', 'backend.ratelimit.redis_unavailable', { ruleName, error: message }); return { outcome: 'skipped_because_redis_is_unavailable' } }`.
   - Step 5: `count <= rule.maximumRequests` → allowed; else
     `retryAfterSeconds = Math.max(1, windowStartSeconds + rule.windowSeconds - nowSeconds)`
     → blocked; log `backend.ratelimit.blocked` with `{ ruleName, count }`
     (subject is not logged when it is an IP; user id is fine).
     `createRedisIncrementWindowCounter(redisUrl)`: lazily creates one
     `RedisCommandClient` via `createRedisCommandClient` (spec 01; stub until
     merged), then `count = Number(await client.send('INCR', [counterKey]))`;
     `if (count === 1) await client.send('EXPIRE', [counterKey, String(windowSeconds + 5)])`
     (5 s slack so the key never expires early); returns `count`. On a send
     error it closes the client, forgets it (next call reconnects) and rethrows.
8. `apps/backend/src/modules/limits/middleware/rate-limit.middleware.ts` —
   replace the stub. `createRateLimitMiddlewareFactory` returns
   `(ruleName) => async (request, response, next)`: subject =
   `await readSessionUserId(request)` → `user:<id>`, else
   `ip:<request.ip ?? 'unknown'>`; decision blocked →
   `next(new TooManyRequestsError('Too many requests. Please wait <n> seconds and try again.', n))`;
   otherwise `next()`. Any unexpected error in the middleware → `next()` with a
   warn log (never blocks traffic by accident). Production instance:
   `rateLimitRequests = createRateLimitMiddlewareFactory({ rateLimiter: new FixedWindowRateLimiter({ incrementWindowCounter: createRedisIncrementWindowCounter(env.redisUrl), clock: systemClock, log: logGenerationPipelineEvent }), readSessionUserId: readSessionUserIdOrNull })`
   where `readSessionUserIdOrNull` calls `getAuthSession` and returns
   `session?.user?.id ?? null`, catching errors → `null`. Express 5 accepts
   async middleware; still wrap the body in `try/catch` so the flow is explicit.
9. `apps/backend/src/modules/limits/repositories/active-generations.repository.ts`
   (new) — the two counts from Contracts with drizzle
   `select({ count: count() })`, returned as one number.
10. `apps/backend/src/modules/limits/services/user-generation-quota.service.ts`
    — replace the stub: `createUserGenerationQuotaChecker` + production
    `assertUserCanStartAnotherGeneration = createUserGenerationQuotaChecker({ activeGenerationsRepository: new PostgresActiveGenerationsRepository(), maximumActiveGenerationsPerUser: env.maxActiveGenerationsPerUser })`.
    Rule: `active >= maximum` → throw (message in R9). Raw drizzle/pg errors are
    wrapped in
    `ServiceUnavailableError('Could not check your running generations. Please try again.')`
    (`.claude/rules/backend-layers.md`).
11. `apps/backend/src/modules/limits/__test-helpers__/fake-window-counter.ts`
    (new) — `Map<string, number>` counter, `failNextIncrementWith(error)`.
12. Tests:
    `apps/backend/src/modules/limits/services/fixed-window-rate-limiter.service.test.ts`,
    `middleware/rate-limit.middleware.test.ts`,
    `services/user-generation-quota.service.test.ts`,
    `repositories/active-generations.repository.integration.test.ts` (all new).
13. `apps/backend/src/modules/health/services/readiness.service.ts` (new) —
    `createReadinessChecker`: run both checks at the same time (`Promise.all` —
    comment: the two checks are independent and the probe must answer fast),
    each wrapped in `checkWithTimeout(check, timeoutMs)` which races the check
    against a timer and returns `'ok'` or `'down'` (never throws).
14. `apps/backend/src/modules/health/controllers/health.controller.ts` — keep
    `getHealth`; add `getReadiness` that calls the production checker and
    answers 200 via
    `ResponseWriter.success(response, report, 'Backend is ready.')` or 503 via
    `response.status(503).json({ success: false, statusCode: 503, message, data: report })`
    (explicit, because `ResponseWriter.serviceUnavailable` has no data field).
    Add `createReadinessController(checkReadiness)` so tests inject the checker.
15. `apps/backend/src/modules/health/routes/health.routes.ts` — add
    `healthRouter.get('/health/ready', asyncHandler(getReadiness))`.
16. `apps/backend/src/modules/health/services/readiness.service.test.ts`,
    `controllers/health.controller.test.ts` (new).
17. `docs/learn/14-secrets-rate-limits-and-readiness.md` (new) — learning note.

## Edge cases

- **E1** Production with `CODEGEN_STREAM_TOKEN_SECRET` set to the repo's default
  string → listed as a problem (R1).
- **E2** Production with a 31-character token secret → problem; a 32-character
  one passes (R1).
- **E3** Production with `OPENROUTER_API_KEY` of any non-empty length → passes
  (only token secrets are length-checked) (R1).
- **E4** Error message contains variable names but never any value, even
  partially (R1, R4).
- **E5** `assertRequiredSecretsArePresent('codegen')` (typo) →
  `UnknownServiceNameError` in development too (R2).
- **E6** Development with nothing set → one warning, boot continues, tokens
  still signed with the dev default (R3, R5).
- **E7** Production, `CODEGEN_STREAM_TOKEN_SECRET` missing but
  `PLAN_STREAM_TOKEN_SECRET` set → codegen getter returns the plan secret
  (fallback order kept, no default used) (R4, R5).
- **E8** Exactly the limit (6th `turns.create` in a window) → allowed; the 7th →
  429 (R6, R7).
- **E9** Window rolls over (clock moves to the next minute) → counter key
  changes, request allowed (R6).
- **E10** `retryAfterSeconds` at the last second of a window → 1, never 0 or
  negative (R7).
- **E11** Anonymous request → subject `ip:<address>`; two different users behind
  one IP are counted separately when signed in (R6).
- **E12** Redis `INCR` throws → request passes, warn logged (R8).
- **E13** Session lookup throws → treated as anonymous, request still counted by
  IP (R6).
- **E14** User at `maximum - 1` active → allowed; at `maximum` → 429 with retry
  30 (R9).
- **E15** Legacy `code_generation` row that already has a `turn_id` is not
  double counted (R9).
- **E16** Postgres hangs on `SELECT 1` → `database: 'down'` after 2 s, response
  still returned (R10).
- **E17** Both dependencies down → 503 naming both (R10).

## Test plan

TDD order: pure secret rules → limiter → middleware → quota → readiness.

- **TP01** (R1, E1, E2, E4) Production backend with one missing secret, one
  default-valued secret and one 31-character secret →
  `MissingRequiredSecretsError` listing exactly those three names and no value
  substring · `packages/service-integrations/src/env/required-secrets.test.ts`
- **TP02** (R1, E3) Production codegeneration service with every variable set
  (token secret ≥ 32 chars, short API keys) → no error ·
  `packages/service-integrations/src/env/required-secrets.test.ts`
- **TP03** (R2, E5) Unknown service name `codegen` in development →
  `UnknownServiceNameError` naming it ·
  `packages/service-integrations/src/env/required-secrets.test.ts`
- **TP04** (R3, E6) Development with no secrets → returns, injected `warn`
  received one message listing names ·
  `packages/service-integrations/src/env/required-secrets.test.ts`
- **TP05** (R4, E7) Production codegen getter with only
  `PLAN_STREAM_TOKEN_SECRET` set returns that value; with nothing set throws
  `MissingRequiredSecretsError` naming `CODEGEN_STREAM_TOKEN_SECRET` ·
  `packages/service-integrations/src/plans/stream-token-secrets.test.ts`
- **TP06** (R5, E6) Development getters with nothing set return the dev
  defaults; with `BETTER_AUTH_SECRET` only, both return it ·
  `packages/service-integrations/src/plans/stream-token-secrets.test.ts`
- **TP07** (R6, E8) Six `turns.create` checks for one user in one window are
  allowed and the seventh is blocked → decisions in order ·
  `apps/backend/src/modules/limits/services/fixed-window-rate-limiter.service.test.ts`
- **TP08** (R6, E9) Advancing the fake clock into the next window resets the
  count → allowed ·
  `apps/backend/src/modules/limits/services/fixed-window-rate-limiter.service.test.ts`
- **TP09** (R7, E10) Blocked at 59 s into the window → `retryAfterSeconds` 1;
  blocked at 10 s → 50 ·
  `apps/backend/src/modules/limits/services/fixed-window-rate-limiter.service.test.ts`
- **TP10** (R8, E12) Counter throws → decision
  `skipped_because_redis_is_unavailable` ·
  `apps/backend/src/modules/limits/services/fixed-window-rate-limiter.service.test.ts`
- **TP11** (R7) Middleware over the limit → `next` receives a
  `TooManyRequestsError` whose `retryAfterSeconds` matches the limiter ·
  `apps/backend/src/modules/limits/middleware/rate-limit.middleware.test.ts`
- **TP12** (R6, E11, E13) Signed-in requests are counted under `user:<id>`,
  anonymous and session-error requests under `ip:<address>` → counter keys
  observed in the fake counter ·
  `apps/backend/src/modules/limits/middleware/rate-limit.middleware.test.ts`
- **TP13** (R8) Middleware with a failing counter calls `next()` with no error ·
  `apps/backend/src/modules/limits/middleware/rate-limit.middleware.test.ts`
- **TP14** (R9, E14) Fake repository reporting `maximum - 1` → resolves;
  reporting `maximum` → `TooManyRequestsError` with the exact message and retry
  30 ·
  `apps/backend/src/modules/limits/services/user-generation-quota.service.test.ts`
- **TP15** (R9, E15) Seeded user with one running turn, one queued legacy
  codegen row without turn, one legacy row with a turn and one completed turn →
  count 2 (skips without Postgres) ·
  `apps/backend/src/modules/limits/repositories/active-generations.repository.integration.test.ts`
- **TP16** (R10, E16) Database check that never resolves with a 20 ms timeout →
  report `database: 'down'`, `redis: 'ok'` ·
  `apps/backend/src/modules/health/services/readiness.service.test.ts`
- **TP17** (R10, E17) Controller with a checker reporting both down → 503 and
  message naming both; both ok → 200 ·
  `apps/backend/src/modules/health/controllers/health.controller.test.ts`
- **TP18** (R11) `getHealth` answers 200 `{ ok: true }` without calling the
  readiness checker → status and body ·
  `apps/backend/src/modules/health/controllers/health.controller.test.ts`
- **TP19** (R4) Production getters with blank or whitespace-only secrets (as
  docker compose passes an unset `${VAR}`) → `MissingRequiredSecretsError` ·
  `packages/service-integrations/src/plans/stream-token-secrets.test.ts`
- **TP20** (R4) Production getters where a variable holds the public development
  default string → `MissingRequiredSecretsError` ·
  `packages/service-integrations/src/plans/stream-token-secrets.test.ts`
- **TP21** (R8) Counter returns a non-finite number → decision
  `skipped_because_redis_is_unavailable` ·
  `apps/backend/src/modules/limits/services/fixed-window-rate-limiter.service.test.ts`
- **TP22** (R6) Anonymous request with no `request.ip` → counted under
  `ip:unknown` ·
  `apps/backend/src/modules/limits/middleware/rate-limit.middleware.test.ts`
- **TP23** (R9) Repository rejects → `ServiceUnavailableError` (503) with
  `Could not check your running generations. Please try again.` ·
  `apps/backend/src/modules/limits/services/user-generation-quota.service.test.ts`
- **TP24** (R10) Ping that rejects immediately or throws synchronously →
  reported `'down'`, checker never rejects ·
  `apps/backend/src/modules/health/services/readiness.service.test.ts`

## Out of scope

- E2B `secure: true` and sandbox egress limits — spec 08 (gateway) and later
  infra work.
- Secret scanning of generated code before commit — later feature.
- Per-plan quotas, billing tiers, spend ledger dashboards — later (the
  `llm_call` ledger from spec 05 is the data source).
- Switching Docker/compose healthchecks to `/health/ready` — spec 99.
- Rate limiting the codeGeneration control server (`/sandbox/heartbeat`) — spec
  09 owns that server; it already requires a signed token.

## Open questions

- **Q1** Spec 00 § L wires the five entrypoints but does not spell the service
  names. — default: accept exactly `backend`, `codegeneration`,
  `plangeneration`, `codegen-orchestrator`, `plan-orchestrator`, plus aliases
  `codegenorchestrator` / `planorchestrator` mapped by `normalizeServiceName`;
  spec 99 removes aliases if unused — blocks: R2.
- **Q2** Should `BETTER_AUTH_SECRET` also be required for the codegeneration
  service? — default: no; it only verifies codegen control tokens, signed with
  `CODEGEN_STREAM_TOKEN_SECRET` — blocks: nothing.
- **Q3** `spec 00` places `stream-token-secrets.test.ts` (TP36 there) in this
  spec's owned file. — default: this spec extends that file; if a merge conflict
  appears, add a sibling `*.production.test.ts` instead — blocks: nothing.
- **Q4** Once R4 makes the getters throw, `verify*StreamToken`
  (`packages/service-integrations/src/plans/index.ts`) throws instead of
  returning `null` in a misconfigured production. — default: accept the throw;
  the boot assertion (R1) prevents reaching it — blocks: nothing.
- **Q5** If `EXPIRE` fails after `INCR` returned 1, the key never gets a TTL.
  `createRedisIncrementWindowCounter` takes a URL, so no test seam exists. —
  default: send `EXPIRE` whenever `count === 1` or `TTL` is `-1`; cover in spec
  01's Redis integration tests — blocks: nothing.
- **Q6** Check-then-insert race: two parallel turn creates at `maximum - 1` both
  pass. — default: accept overshoot of up to N-1; document in the learning note
  — blocks: nothing.
- **Q7** Behind the load balancer `request.ip` is the balancer address (no
  `trust proxy` in `server.ts`), so anonymous callers share one bucket. —
  default: spec 99 sets `trust proxy`; spec 14 keeps `ip:<request.ip>` — blocks:
  nothing.
- **Q8** Stuck legacy `code_generation` rows (`running` after a worker crash)
  count forever and lock a user out. — default: no staleness cutoff in spec 14;
  spec 01's reclaim fixes stuck rows — blocks: nothing.
- **Q9** `createRedisCommandClient` is a stub until spec 01 merges, so rate
  limiting fails open and `/health/ready` answers 503 in this branch. — default:
  merge order 01 before 14 or accept until then — blocks: nothing.
- **Q10** `NODE_ENV` is compared exactly to `'production'`; `prod` falls into
  the development path. Session lookup in the middleware has no timeout. —
  default: keep both as written — blocks: nothing.

## Verification

```
bun test packages/service-integrations/src/env packages/service-integrations/src/plans apps/backend/src/modules/limits apps/backend/src/modules/health
bunx turbo run check-types --filter=@repo/service-integrations --filter=backend
docker compose up -d postgres redis && bun test apps/backend/src/modules/limits
bunx turbo run lint --filter='!mobile' && bun run format:check && bunx turbo run check-types --filter='!mobile' && bun test && bunx turbo run build --filter='!mobile'
bash .claude/scripts/repo-checks.sh .claude/worktrees/001-architecture-revamp-14 <base-sha>
```

Bun services have no lint script; lint does not cover
`packages/service-integrations`. Manual:
`NODE_ENV=production bun run --cwd apps/backend start` with no secrets → process
exits with the names listed.

## How to write the code (beginner-friendly rules for this spec)

Follow `../coding-style.md`, and write it so a first-year student building their
first project can read it top to bottom. For this spec in particular:

- The secrets check is a table plus one loop. No regular expressions, no clever
  `reduce`. Name helpers for what they decide:
  `isPublicDevelopmentDefault(value)`, `isTooShortForATokenSecret(value)`.
- Never print, log or include a secret value in an error — only its variable
  name. Say so in a comment next to the error.
- The rate limiter's window maths gets a three-line comment with a worked
  example ("at 12:00:59 with a 60 s window, the window started at 12:00:00 and
  ends in 1 s").
- Write the fail-open choice as an explicit `if` with a comment explaining why,
  not as a swallowed error.
- Readiness: one helper `checkWithTimeout(check, timeoutMs)` that returns
  `'ok' | 'down'`; no nested promises beyond that.
- Long, descriptive names (`assertUserCanStartAnotherGeneration`,
  `countActiveGenerationsForUser`, `createRedisIncrementWindowCounter`).

## Learning note

Write `docs/learn/14-secrets-rate-limits-and-readiness.md`: why a public default
secret is dangerous (draw token = payload + HMAC signature), how a fixed-window
counter works with `INCR`/`EXPIRE` (ASCII timeline of a minute), fail-open vs
fail-closed with the trade-off we chose, how the active-generation quota is
counted, and the difference between liveness (`/health`) and readiness
(`/health/ready`). Include how to try it: `curl` the same route seven times and
watch the 429 with `Retry-After`; stop Redis and call `/health/ready`.
