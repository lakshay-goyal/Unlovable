# 15 — The plan worker on a durable queue

Feature `001-architecture-revamp`, spec 15. The plan worker stops losing jobs,
stops overwriting finished plans, and stops hanging on a stalled model.

## 1. The problem

The old worker read jobs with `BLPOP plans:workers`. `BLPOP` removes the job
from Redis the moment it is read. If the worker crashed or was redeployed in the
middle of a plan, the job was gone and the `prompt_plan` row stayed `running`
forever. Every status write was also unconditional, so a late "failed" could
overwrite a "completed", and the query model had no timeout, so one stalled
OpenRouter request blocked the worker for good.

## 2. BLPOP vs a consumer group

```
BLPOP (old)                         Redis stream + consumer group (new)
-----------                         -----------------------------------
list: [job]                         stream:jobs:plan: ... 1-0 {job} ...
   │ BLPOP                                     │ XREADGROUP (group plan-workers)
   ▼                                           ▼
worker has job, Redis has nothing   pending list: 1-0 owned by plan-host-1
   │ crash                                     │ handler finishes      │ crash
   ▼                                           ▼                       ▼
job lost                             XACK → acknowledged      stays pending; after
                                     (removed from pending)   PLAN_JOB_RECLAIM_IDLE_MS
                                                              another worker claims it
```

A message moves from **pending** to **acknowledged** only when the handler
returns. If the handler throws, the queue retries with back-off
(`JOB_RETRY_DELAYS_MS`); after `JOB_DEFAULT_MAX_ATTEMPTS` it is dead-lettered
and `createPlanDeadLetterHandler` marks the plan `failed` with
`This plan request failed too many times and was stopped. Please try again.`

## 3. Idempotent replay

"Idempotent" means running the same job twice leaves the same result as running
it once. The `prompt_plan` status only moves forward:

```
queued ─┐
assigned┼─► running ─► completed
running ┘      │
               └─────► failed   (also allowed straight from queued/assigned)
```

`PostgresPlanJobRepository` puts the allowed "from" statuses in every `WHERE`:

- `markPlanAsRunningIfStillWaiting` — from `queued`/`assigned`/`running`. If no
  row moved, it reads the status: `completed`/`failed` → `already_finished` (the
  job is skipped with `worker.job.replay_skipped`); no row → `missing`
  (`PermanentJobFailure`, no retry).
- `save…WhileRunning` and `markPlanAsCompletedWhileRunning` — only while
  `running`. A `false` result means someone else (the stale-plan reaper) already
  finished the row; the worker stops quietly.
- `markPlanAsFailedIfNotFinished` — never touches a `completed` plan.

A job redelivered after a crash finds its row still `running`, claims it again
and finishes it, which is correct because the first attempt never finished.

## 4. Why stage failures are not retried

By the time validation, meaning or design throws, `query_meaning_delta` and
`design_doc_delta` events have already streamed to the browser. A queue retry
would replay half a plan into the same WebSocket. So `runPlanJob` catches stage
errors, marks the plan failed, publishes one `error` event and returns
`'failed'`; the user resubmits. Only the first step — claiming the row — is
allowed to throw: if Postgres is down nothing has been streamed yet, so a retry
is safe.

## 5. The 30 s model timeout

`ChatOpenRouter` has no timeout field, but every LangChain call accepts a
`timeout` option. `OpenRouterChatModelWithRequestTimeout` (in
`query-intelligence/model.ts`) overrides `invoke` and `stream` to add
`timeout: QUERY_MODEL_TIMEOUT_MS` when the caller did not pass one, and renames
LangChain's "The operation timed out." to a message that says it was a timeout.
`withStructuredOutput` calls `invoke` underneath, so `validation.ts` and
`meaning.ts` get the timeout without edits. `maxRetries: 1` stops LangChain's
own retry from multiplying the wait.

## 6. Walk-through of one job

1. The backend appends an **envelope** (`jobId`, `attempt`, `payload` with
   `planId`, `prompt`, `techStack`, …) to `stream:jobs:plan`.
2. A worker in group `plan-workers` reads it with `XREADGROUP`. The entry is now
   **pending** and owned by that worker; while the job runs the worker extends
   its **lease** every `PLAN_JOB_LEASE_EXTEND_INTERVAL_MS`.
3. `createPlanJobHandler` turns the envelope into a `PlanWorkerJob` (adds
   `workerId` and `assignedAt`) and calls `runPlanJob`.
4. `runPlanJob` **claims** the row (`markPlanAsRunningIfStillWaiting`) and
   publishes `claimed`. A finished row is skipped; a missing row is a
   `PermanentJobFailure`.
5. Validation, meaning and design run in order. After each one the result is
   saved (`save…WhileRunning`) and an event is published; design streams
   `design_doc_delta` events while it writes.
6. `markPlanAsCompletedWhileRunning` stores the plan and `completed` is
   published. The handler returns, and the queue **acks** the entry (`XACK`), so
   it leaves the pending list.
7. If step 4 threw, the queue retries with back-off. After
   `JOB_DEFAULT_MAX_ATTEMPTS` the entry is **dead-lettered** and the plan is
   marked `failed`.

## 7. Glossary

- **Consumer group** — a named set of workers sharing one stream; each entry
  goes to one worker in the group.
- **Pending entry** — an entry a worker has read but not yet acknowledged. Redis
  keeps it, so a crash does not lose it.
- **Ack** (`XACK`) — "this entry is done"; it leaves the pending list.
- **Lease** — how long a worker may hold a pending entry without reporting in.
  Idle longer than `PLAN_JOB_RECLAIM_IDLE_MS` and another worker reclaims it.
- **Dead letter** — where an entry goes after too many failed attempts; the plan
  is failed so the user is not left waiting.
- **Idempotent** — running the same job twice gives the same result as running
  it once (section 3).

## 8. Files in reading order

1. `apps/plan-generation-worker/src/features/plans/plan-generation-config.ts` —
   the new constants.
2. `worker/plan-job-repository.ts` — forward-only status writes.
3. `worker/plan-job-processor.ts` — `runPlanJob`, a numbered recipe.
4. `worker/plan-job-failure.ts` — `recordPlanJobFailure`.
5. `worker/plan-job-consumer.ts` — envelope → job, dead-letter handler,
   `startPlanJobConsumer` / `stopPlanJobConsumer`.
6. `worker/plan-job-dependencies.ts` — the real collaborators, loaded on first
   use so importing the worker in a test opens no database or Redis.

## 9. Try it

1. `docker compose up -d postgres redis qdrant` and `bun run db:migrate`.
2. Start the worker: `bun run --cwd apps/plan-generation-worker dev`.
3. Enqueue a plan (after spec 13 the backend `POST` plan does this).
4. Kill the worker mid-plan (`Ctrl+C` waits for in-flight jobs; `kill -9`
   simulates a crash).
5. Restart it. After `PLAN_JOB_RECLAIM_IDLE_MS` (2 min) the pending entry is
   reclaimed and the plan finishes.

Tests: `bun test apps/plan-generation-worker` (unit), and with Postgres running
`bun test apps/plan-generation-worker/src/features/plans/worker/plan-job-repository.integration.test.ts`.
