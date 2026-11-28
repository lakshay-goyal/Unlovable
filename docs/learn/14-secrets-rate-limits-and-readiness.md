# 14 — Secrets, rate limits and readiness

Feature `001-architecture-revamp`, spec 14. Three small guards that keep the
backend safe and honest: production refuses to boot with weak secrets, write
routes are rate limited, and `/health/ready` tells the load balancer the truth.

## 1. Why a public default secret is dangerous

A stream token is two parts joined by a dot:

```
 base64(payload) . base64(HMAC_SHA256(secret, payload))
 { jobId, userId,   signature only someone holding
   expiresAt }      the secret can produce
```

The server trusts a token when it can recompute the same signature. Before this
spec, if `CODEGEN_STREAM_TOKEN_SECRET`, `PLAN_STREAM_TOKEN_SECRET` and
`BETTER_AUTH_SECRET` were all missing, the secret fell back to
`unlovable-dev-stream-secret`, a string anyone can read in the repo. With it,
anyone can sign `{ userId: "someone-else" }` and read another user's code or
control their sandbox.

Now:

- `assertRequiredSecretsArePresent(serviceName)` runs first in every entrypoint.
  In production it throws `MissingRequiredSecretsError` listing every required
  variable that is missing, blank, shorter than 32 characters (token secrets
  only) or equal to a public default. Only **names** are printed, never values.
- In development it logs one warning `config.secrets.missing_in_development` and
  keeps booting with the defaults.
- A misspelt service name (`'codegen'`) always throws: it is a bug in an
  entrypoint, not a configuration problem.
- `getPlanStreamTokenSecret` / `getCodegenStreamTokenSecret` keep their fallback
  order, but in production they skip blank values and public defaults, and throw
  instead of returning a default.

## 2. Fixed-window rate limiting with `INCR` / `EXPIRE`

Each request is counted under a key made of the rule, the subject and the start
of the current window:

```
 ratelimit:turns.create:user:u1:1767268800
                         │       └ window start, in whole seconds
                         └ user:<id> when signed in, else ip:<address>
```

A minute with the `turns.create` rule (6 per 60 s):

```
 12:00:00                                         12:01:00
 |--1--2--3--4--5--6------7------------------------|--1-- ...
  allowed (count ≤ 6)     blocked: 429,            new window, new key,
                          Retry-After = 12:01:00 − now   count starts at 1
```

Redis does the counting: `INCR key` returns the new count; when it returns 1 the
key is new, so we also send `EXPIRE key 65` (window plus 5 s slack) so old
windows clean themselves up. If that `EXPIRE` is lost (the connection drops
right after `INCR`), the next request in the window sees a count above 1, asks
`TTL key`, and on `-1` (no expiry) sends the `EXPIRE` again, so no key is left
behind forever. `retryAfterSeconds` is the whole seconds left in the window,
never less than 1.

The rule table lives in `apps/backend/src/modules/limits/rate-limit-rules.ts`.

A fixed window allows a small burst at the edge (6 at 12:00:59 and 6 more at
12:01:00). For these limits that is fine, and the code stays two or three
commands long.

## 3. Fail open vs fail closed

If Redis is unreachable (or returns something that is not a number) the limiter
logs `backend.ratelimit.redis_unavailable` and **lets the request through**.

- Fail closed would block every write and heartbeat during a Redis blip: a small
  incident becomes a full outage.
- Fail open costs little here: when Redis is down the job queues are down too,
  so a write fails a moment later at enqueue with a clear 503.

The middleware also lets the request through if anything inside it breaks
unexpectedly; a session lookup that throws just counts the request by IP.

## 4. The active-generation quota

`assertUserCanStartAnotherGeneration(userId)` counts:

```
 turns with status queued | running
 + legacy code_generation rows with turn_id IS NULL
   and status queued | assigned | running
```

A legacy row that already has a `turn_id` is counted through its turn, so it is
not counted twice. At `MAX_ACTIVE_GENERATIONS_PER_USER` or more the request gets
`429` with `Retry-After: 30`. A database error becomes a `503` with a plain
message; the raw Postgres message never reaches the client.

Known gaps: two requests at the same moment can both pass at `maximum − 1`
(check, then insert), and a generation stuck in `running` after a worker crash
keeps counting until spec 01's reclaim fixes it.

## 5. Liveness vs readiness

| Probe               | Question                        | Touches         |
| ------------------- | ------------------------------- | --------------- |
| `GET /health`       | Is the process alive?           | nothing         |
| `GET /health/ready` | Can it serve traffic right now? | Postgres, Redis |

Readiness runs `SELECT 1` and `PING` at the same time, each raced against a
2-second timer. Each answers `ok` or `down`; the probe never hangs and never
throws. Both ok → `200`; otherwise `503` naming each part, for example
`Backend is not ready: database=down, redis=ok.`

Restarting a container because Postgres is slow would not help, so Docker keeps
using liveness; the load balancer should use readiness (switched in spec 99).

## 6. Try it

```bash
# Seven turns in one minute: the seventh answers 429 with a Retry-After header.
for i in 1 2 3 4 5 6 7; do
  curl -s -o /dev/null -w '%{http_code} ' -X POST \
    -H 'Cookie: <your session cookie>' -H 'Content-Type: application/json' \
    -d '{"message":"Make the header blue"}' \
    http://localhost:3002/api/projects/<projectId>/turns
done

# Stop Redis and ask for readiness: 503 with redis=down.
docker compose stop redis
curl -i http://localhost:3002/health/ready

# Production with no secrets refuses to boot and lists the names.
NODE_ENV=production bun run --cwd apps/backend start
```

Until spec 01 merges, `createRedisCommandClient` is a stub, so in this branch
rate limiting always fails open and `/health/ready` reports `redis=down`.
