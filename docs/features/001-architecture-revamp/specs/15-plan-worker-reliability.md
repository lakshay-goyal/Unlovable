# Spec 15 — Plan worker reliability

Feature: 001-architecture-revamp · Task: T15 · Tier: standard · P: P6,P7 ·
Depends: T00

## Problem

The plan worker loses jobs and can overwrite finished plans:

- It reads jobs with `BLPOP`
  (`apps/plan-generation-worker/src/features/plans/worker/runtime.ts:47-86`).
  `BLPOP` deletes the job before work starts, so a crash or deploy mid-job loses
  it and the `prompt_plan` row stays `running` forever
  (`docs/architecture-revamp.html` § "Jobs are lost on crash").
- Every status write is unconditional (`worker/repository.ts:15-128`,
  `.where(eq(promptPlan.id, job.planId))`). A late `markFailed` can overwrite
  `completed`, and a replayed job re-runs from scratch over a finished plan.
- The query model has no timeout (`query-intelligence/model.ts:12-23`), so a
  stalled OpenRouter request blocks the worker forever.
- The worker starts as an import side effect (`worker/index.ts:9`
  `void startWorker();`), which makes the module impossible to import in a test
  without starting a Redis loop.

After spec 00 the backend still pushes the legacy list; spec 13 switches it to
`stream:jobs:plan`, and spec 00 added `startPlanJobConsumer()` as a stub that
runs the legacy loop (`worker/plan-job-consumer.ts`). When this task is done,
plan jobs are read from the durable stream with retries and a dead-letter path,
status writes only move forward, model calls time out, and the worker stops
gracefully on `SIGTERM`.

## Requirements

- **R1** (P6) When `startPlanJobConsumer()` runs, the plan worker shall consume
  `stream:jobs:plan` with consumer group `plan-workers` through
  `RedisStreamJobConsumer<PlanGenerateJobPayload>`, `PLAN_WORKER_CONCURRENCY`
  loops, `JOB_DEFAULT_MAX_ATTEMPTS` attempts and `JOB_RETRY_DELAYS_MS` back-off,
  validating payloads with `parsePlanJobPayload`.
- **R2** (P6) When a plan job is delivered, the plan worker shall build a
  `PlanWorkerJob` from the envelope (`jobId` = envelope job id, payload fields,
  `workerId` = the consumer's worker name, `assignedAt` = now) and run the plan
  processor with it.
- **R3** (P6) When a delivered job's plan is already `completed` or `failed`,
  the plan worker shall log `worker.job.replay_skipped` and finish the job
  without running any stage or publishing any event.
- **R4** (P6) If a stage (validation, meaning, design) throws, then the plan
  worker shall mark the plan `failed` with the error message, publish one
  `error` plan event, and finish the job without a queue retry.
- **R5** (P6) If marking the plan as running fails (database unavailable), then
  the plan worker shall rethrow so the durable queue retries the job.
- **R6** (P6) When the durable queue dead-letters a plan job, the plan worker
  shall mark the plan `failed` with
  `This plan request failed too many times and was stopped. Please try again.`
  and publish an `error` plan event; a dead-lettered entry without a readable
  envelope shall only be logged.
- **R7** (P7) The plan job repository shall only move a plan forward: running
  from `queued`/`assigned`/`running`; query validation, query meaning and
  completed only while `running`; failed only from
  `queued`/`assigned`/`running`.
- **R8** (P7) Every query-intelligence model call made through
  `createQueryModel()` shall be aborted after `QUERY_MODEL_TIMEOUT_MS` (30 s)
  and surface as an error.
- **R9** (P6) When `stopPlanJobConsumer()` is called, the plan worker shall stop
  reading new jobs and wait for in-flight jobs via `consumer.stop()`.

## Decisions

- **Stage failures are permanent.** By the time a stage fails,
  `query_meaning_delta` / `design_doc_delta` events have already streamed to the
  client; a silent queue retry would replay half a plan into the same WebSocket.
  The user resubmits instead — the existing behaviour of `handleJobFailure`
  (`runtime.ts:15-44`).
- **Infrastructure failures are retried.** Only
  `markPlanAsRunningIfStillWaiting` throwing (Postgres down) is rethrown:
  nothing has been streamed yet, so a retry is safe.
- **`runtime.ts` is deleted.** Its failure helper moves to
  `plan-job-failure.ts`; the BLPOP loop goes away. `worker/index.ts` becomes a
  plain re-export file with no side effect. Spec 00 calls
  `startPlanJobConsumer()` from `apps/plan-generation-worker/src/index.ts`.
- **Timeout mechanism:** `ChatOpenRouter`
  (`node_modules/@langchain/openrouter/dist/chat_models/types.d.ts:16-104`) has
  no timeout field, but LangChain's call config accepts `timeout` (ms)
  (`node_modules/@langchain/core/dist/runnables/types.d.ts:62`).
  `withConfig({ timeout })` would return a plain `Runnable` and break
  `createQueryModel().withStructuredOutput(…)` in
  `query-intelligence/meaning.ts:124`. So `model.ts` returns a small subclass
  `OpenRouterChatModelWithRequestTimeout` that overrides `invoke` and `stream`
  to add `timeout` when the caller did not pass one. `withStructuredOutput`
  delegates to the model's `invoke`, so every current call site
  (`validation.ts`, `meaning.ts:59,91,134`) gets the timeout without being
  edited. `maxRetries: 1` is set so LangChain's own retry cannot multiply the
  wait.
- **Concurrency 2** (`PLAN_WORKER_CONCURRENCY` constant): plan jobs are
  LLM-bound and short; two at once halves queueing without stressing OpenRouter
  limits. Constant, not env (workflow "Wave-1 rules").
- **Events stay pub/sub** on `plans:events` (`worker/events.ts:10-42`): the plan
  WebSocket in the plan orchestrator reads them unchanged (D12).
- Processor and repository get their collaborators injected (a
  `PlanJobDependencies` object with production defaults), so tests run without
  Redis, Postgres or OpenRouter.

## Contracts

Shared shapes (`PlanGenerateJobPayload`, `JobEnvelope`, `JobHandlerContext`,
`RedisStreamJobConsumer`, `PermanentJobFailure`, `parsePlanJobPayload`,
`PLAN_JOBS_STREAM`, `PLAN_WORKERS_GROUP`, `JOB_DEFAULT_MAX_ATTEMPTS`,
`JOB_RETRY_DELAYS_MS`) come from spec 00 § B–E. New shapes:

```ts
// apps/plan-generation-worker/src/features/plans/plan-generation-config.ts (additions)
export const PLAN_WORKER_CONCURRENCY = 2;
export const PLAN_JOB_LEASE_EXTEND_INTERVAL_MS = 30_000;
export const PLAN_JOB_RECLAIM_IDLE_MS = 120_000;
export const PLAN_JOB_BLOCK_TIMEOUT_MS = 5_000;
export const QUERY_MODEL_TIMEOUT_MS = 30_000;
export const DEAD_LETTERED_PLAN_MESSAGE =
  'This plan request failed too many times and was stopped. Please try again.';

// worker/plan-job-repository.ts (new; replaces repository.ts)
export type PlanRunningClaim = 'started' | 'already_finished' | 'missing';
export interface PlanJobRepository {
  markPlanAsRunningIfStillWaiting(
    job: PlanWorkerJob
  ): Promise<PlanRunningClaim>;
  saveQueryValidationWhileRunning(
    job: PlanWorkerJob,
    validation: QueryValidationResult
  ): Promise<boolean>;
  saveQueryMeaningWhileRunning(
    job: PlanWorkerJob,
    meaning: QueryMeaning
  ): Promise<boolean>;
  markPlanAsCompletedWhileRunning(
    job: PlanWorkerJob,
    plan: GeneratedPlan
  ): Promise<boolean>;
  markPlanAsFailedIfNotFinished(input: {
    planId: string;
    message: string;
  }): Promise<boolean>;
}
export class PostgresPlanJobRepository implements PlanJobRepository {
  constructor(database = db);
}

// worker/plan-job-processor.ts (new; replaces processor.ts)
export type PlanStageFunctions = {
  validatePlanQuery: typeof validatePlanQuery;
  extractPlanQueryMeaning: typeof extractPlanQueryMeaning;
  buildDesignPlan: typeof buildDesignPlan;
};
export type PlanJobDependencies = {
  repository: PlanJobRepository;
  publishEvent(event: PlanStreamEvent): Promise<void>; // production: publishSafely from events.ts
  stages: PlanStageFunctions;
  clock: Clock;
};
export type PlanJobOutcome =
  | 'completed'
  | 'completed_invalid_query'
  | 'failed'
  | 'replay_skipped';
export async function runPlanJob(
  job: PlanWorkerJob,
  dependencies?: PlanJobDependencies
): Promise<PlanJobOutcome>;

// worker/plan-job-failure.ts (new; moved from runtime.ts:15-44)
export async function recordPlanJobFailure(input: {
  job: PlanWorkerJob;
  message: string;
  dependencies: PlanJobDependencies;
}): Promise<void>;

// worker/plan-job-consumer.ts (replaces spec 00 stub; signatures kept)
export async function startPlanJobConsumer(): Promise<void>;
export async function stopPlanJobConsumer(): Promise<void>;
export function createPlanJobHandler(
  dependencies: PlanJobDependencies
): (
  envelope: JobEnvelope<PlanGenerateJobPayload>,
  context: JobHandlerContext
) => Promise<void>;
export function createPlanDeadLetterHandler(
  dependencies: PlanJobDependencies
): (input: {
  envelope: JobEnvelope<PlanGenerateJobPayload> | null;
  rawEntry: string;
  errorMessage: string;
}) => Promise<void>;

// query-intelligence/model.ts
export class OpenRouterChatModelWithRequestTimeout extends ChatOpenRouter {
  constructor(
    fields: ConstructorParameters<typeof ChatOpenRouter>[0],
    defaultTimeoutMs: number
  );
  // override invoke(input, options) and stream(input, options): options = { ...options, timeout: options?.timeout ?? this.defaultTimeoutMs }
}
export function createQueryModel(): OpenRouterChatModelWithRequestTimeout; // same call sites, now with QUERY_MODEL_TIMEOUT_MS and maxRetries: 1
```

```sql
-- markPlanAsRunningIfStillWaiting
UPDATE prompt_plan SET status = 'running', worker_id = $workerId, started_at = now(), updated_at = now()
 WHERE id = $planId AND status IN ('queued', 'assigned', 'running')
RETURNING id;
-- 0 rows → SELECT status FROM prompt_plan WHERE id = $planId  → 'completed'|'failed' => 'already_finished'; no row => 'missing'
-- saveQueryValidationWhileRunning / saveQueryMeaningWhileRunning / markPlanAsCompletedWhileRunning: ... WHERE id = $planId AND status = 'running' RETURNING id
-- markPlanAsFailedIfNotFinished: SET status='failed', error_message=$message, completed_at=now(), updated_at=now() WHERE id=$planId AND status IN ('queued','assigned','running') RETURNING id
```

Note: a replayed job whose row is still `running` (the earlier attempt crashed)
gets `'started'` again and re-runs — correct, because the crashed attempt never
finished.

## Changes

1. `apps/plan-generation-worker/src/features/plans/plan-generation-config.ts` —
   add the constants above (keep existing ones).
2. `apps/plan-generation-worker/src/features/plans/prompt-analysis/openrouter-prompt-analysis-model.ts`
   — add `OpenRouterChatModelWithRequestTimeout`; `createQueryModel()` builds it
   with the existing fields plus `maxRetries: 1` and `QUERY_MODEL_TIMEOUT_MS`.
   Keep `assertOpenRouterConfigured`, `assertQuerySize`,
   `extractTextFromModelMessage`, `parseJsonObject` untouched (other modules
   import them).
3. `apps/plan-generation-worker/src/features/plans/query-intelligence/model.test.ts`
   (new).
4. `apps/plan-generation-worker/src/features/plans/worker/plan-job-repository.ts`
   (new) — class with one method per SQL statement above, each with a one-line
   comment naming the allowed transition; logs keep the existing stage names
   (`worker.db.mark_running.start` …) so dashboards stay the same.
5. `apps/plan-generation-worker/src/features/plans/worker/repository.ts` —
   delete (replaced by step 4; only `processor.ts` and `runtime.ts` import it,
   both replaced here).
6. `apps/plan-generation-worker/src/features/plans/worker/plan-job-processor.ts`
   (new) — `runPlanJob(job, dependencies = productionPlanJobDependencies)`, same
   stage order and same events as `processor.ts:14-178`, with these steps:
   - Step 1: `claim = await repository.markPlanAsRunningIfStillWaiting(job)`
     (errors propagate → retry, R5). `already_finished` → log
     `worker.job.replay_skipped`, return `'replay_skipped'`. `missing` → throw
     `new PermanentJobFailure('Plan <planId> does not exist.')`.
   - Step 2: publish `claimed`.
   - Step 3:
     `try { …validation → meaning → design → completed… } catch (error) { await recordPlanJobFailure(...); return 'failed' }`.
     Inside, each save uses the `…WhileRunning` method; if it returns `false`
     (row no longer running — e.g. the stale reaper of spec 16 failed it), log
     `worker.job.row_no_longer_running` and return `'failed'` without publishing
     more events.
   - Invalid query path returns `'completed_invalid_query'` (same events as
     today, `processor.ts:50-68`).
7. `apps/plan-generation-worker/src/features/plans/worker/processor.ts` — delete
   (replaced by step 6).
8. `apps/plan-generation-worker/src/features/plans/worker/plan-job-failure.ts`
   (new) — `recordPlanJobFailure`: log `worker.job.failed`;
   `markPlanAsFailedIfNotFinished` inside `try/catch` (log
   `worker.db.mark_failed.failed` on error); publish `error` event with
   `workerId` and message when the mark returned `true` or threw. When it
   returned `false` (row already finished, e.g. failed by the spec 16 reaper,
   which published its own error) log `worker.job.failure_already_recorded` and
   publish nothing (TP12). Otherwise same behaviour as `runtime.ts:15-44`.
9. `apps/plan-generation-worker/src/features/plans/worker/runtime.ts` — delete
   (BLPOP loop retired; failure helper moved in step 8).
10. `apps/plan-generation-worker/src/features/plans/worker/plan-job-consumer.ts`
    — replace the stub:
    - `createPlanJobHandler(deps)` returns
      `async (envelope, context) => { const job = buildPlanWorkerJobFromEnvelope(envelope, context, deps.clock); await runPlanJob(job, deps); }`.
    - `buildPlanWorkerJobFromEnvelope`:
      `{ jobId: envelope.jobId, planId, userId, prompt, techStack, mode, createdAt: payload.createdAt, workerId: context.workerName, assignedAt: clock.now().toISOString() }`
      (drop `kind`).
    - `createPlanDeadLetterHandler(deps)`: envelope `null` → log
      `worker.job.dead_letter_unreadable` with `rawEntry` length only; otherwise
      `markPlanAsFailedIfNotFinished({ planId, message: DEAD_LETTERED_PLAN_MESSAGE })`
      and publish `error` (`workerId: 'dead-letter'`) only when that returned
      `true` (TP12). An envelope whose `payload.planId` is not a non-empty
      string is treated like `null` (log only); any other invalid payload field
      still fails the plan (TP13). Never throws (wrap in `try/catch`, log
      `worker.job.dead_letter_record_failed`).
    - `startPlanJobConsumer()`: creates one `RedisStreamJobConsumer` with
      `{ redisUrl: REDIS_URL, streamKey: PLAN_JOBS_STREAM, groupName: PLAN_WORKERS_GROUP, workerNamePrefix: 'plan', concurrency: PLAN_WORKER_CONCURRENCY, maxAttempts: JOB_DEFAULT_MAX_ATTEMPTS, retryDelaysMs: JOB_RETRY_DELAYS_MS, leaseExtendIntervalMs, reclaimIdleAfterMs, blockTimeoutMs, parsePayload: parsePlanJobPayload, handleJob, onJobDeadLettered, log: logGenerationPipelineEvent }`,
      stores it in a module variable, logs `worker.start` with the stream name,
      awaits `start()`. Calling it twice returns without creating a second
      consumer. If `start()` rejects, clear the module variable and rethrow so
      the next call builds a fresh consumer (TP17). Optional first parameter
      `createConsumer` (see TP10 note).
    - `stopPlanJobConsumer()`: `await consumer?.stop()`; clears the module
      variable (so a later start builds a new consumer); logs `worker.stop`.
11. `apps/plan-generation-worker/src/features/plans/worker/index.ts` — remove
    `void startWorker();`; re-export `startPlanJobConsumer`,
    `stopPlanJobConsumer`.
12. `apps/plan-generation-worker/src/features/plans/worker/plan-worker-event-publisher.ts`
    — unchanged behaviour; export `publishSafely` (already exported) for the
    production dependencies.
13. `apps/plan-generation-worker/src/features/plans/worker/__tests__/in-memory-plan-job-repository.ts`
    (new, written in the TDD stage) — `Map<planId, { status, … }>` with the same
    transition rules; shared fixtures in `__tests__/plan-job-test-fixtures.ts`.
    Lives in `__tests__/` (not `__test-helpers__/`) so the TDD path guard treats
    it as test code.
14. Tests (new): `worker/plan-job-processor.test.ts`,
    `worker/plan-job-consumer.test.ts`,
    `worker/plan-job-repository.integration.test.ts`.
15. `docs/learn/15-plan-worker-on-a-durable-queue.md` (new).

## Edge cases

- **E1** Job delivered twice after a crash (row still `running`) → re-runs once
  more and completes (R3 note, R2).
- **E2** Job delivered after the plan already completed → no events, no writes
  (R3).
- **E3** Plan row deleted (user deleted) → `PermanentJobFailure`, dead-lettered
  without retries (R2).
- **E4** OpenRouter stalls → timeout after 30 s → stage error → plan failed +
  one `error` event (R8, R4).
- **E5** Postgres down when claiming → rethrow, the queue retries with back-off,
  after 3 attempts dead-letter marks the plan failed (R5, R6).
- **E6** Reaper (spec 16) failed the row while a stage ran → later saves return
  `false`, worker stops quietly; the reaper already published the error (R7).
- **E7** Late `markFailed` after `completed` → no row moves, `completed` kept
  (R7).
- **E8** Dead-letter entry with unreadable JSON → logged only (R6).
- **E9** `SIGTERM` during a job → `stop()` waits; an unfinished entry stays
  pending and another worker reclaims it (R9).
- **E10** Caller already passes its own `timeout` in call options → that value
  wins (R8).

## Test plan

- **TP01** (R8, E10) `OpenRouterChatModelWithRequestTimeout.invoke` against a
  local `Bun.serve` that never answers, with a 50 ms default → rejects with a
  timeout/abort error; an explicit `timeout` option overrides the default ·
  `apps/plan-generation-worker/src/features/plans/query-intelligence/model.test.ts`
- **TP02** (R8) `createQueryModel()` returns the timeout subclass and
  `withStructuredOutput` on it still resolves the structured call against a
  local server returning a canned completion → parsed object ·
  `apps/plan-generation-worker/src/features/plans/query-intelligence/model.test.ts`
- **TP03** (R2) A valid plan with fake stages → events
  `claimed, query_validation, query_meaning, design_doc, completed` in order and
  repository status `completed` ·
  `apps/plan-generation-worker/src/features/plans/worker/plan-job-processor.test.ts`
- **TP04** (R3, E2) Plan already `completed` → outcome `replay_skipped`, zero
  events, status unchanged ·
  `apps/plan-generation-worker/src/features/plans/worker/plan-job-processor.test.ts`
- **TP05** (R4, E4) Meaning stage throws → status `failed` with the message,
  exactly one `error` event after `claimed`, outcome `failed` (no throw) ·
  `apps/plan-generation-worker/src/features/plans/worker/plan-job-processor.test.ts`
- **TP06** (R5, E5) Repository claim throws → `runPlanJob` rejects with the same
  error and no event is published ·
  `apps/plan-generation-worker/src/features/plans/worker/plan-job-processor.test.ts`
- **TP07** (R7, E6) Row moved to `failed` between stages → remaining saves
  return false, no `completed` event ·
  `apps/plan-generation-worker/src/features/plans/worker/plan-job-processor.test.ts`
- **TP08** (R2, E3) Handler maps the envelope to a `PlanWorkerJob` with
  `workerId` = context worker name and `assignedAt` from the fake clock; a
  missing plan raises `PermanentJobFailure` ·
  `apps/plan-generation-worker/src/features/plans/worker/plan-job-consumer.test.ts`
- **TP09** (R6, E8) Dead-letter handler with an envelope → plan failed with
  `DEAD_LETTERED_PLAN_MESSAGE` and one `error` event; with `null` envelope →
  nothing written, no throw ·
  `apps/plan-generation-worker/src/features/plans/worker/plan-job-consumer.test.ts`
- **TP10** (R1, R9) `startPlanJobConsumer` called twice creates one consumer
  configured with the plan stream, group and constants, and
  `stopPlanJobConsumer` resolves (consumer factory injected as a fake that
  records options) ·
  `apps/plan-generation-worker/src/features/plans/worker/plan-job-consumer.test.ts`
- **TP11** (R7, E7) Postgres repository: completed plan cannot be failed,
  running plan can be completed once, queued plan claims to `started` (skips
  without Postgres) ·
  `apps/plan-generation-worker/src/features/plans/worker/plan-job-repository.integration.test.ts`

- **TP12** (R4, R6, R7) A stage error on a plan already `failed` by someone
  else, and a dead-lettered job whose plan is already `completed` → status
  unchanged, zero `error` events ·
  `apps/plan-generation-worker/src/features/plans/worker/plan-job-processor.test.ts`,
  `apps/plan-generation-worker/src/features/plans/worker/plan-job-consumer.test.ts`
- **TP13** (R6) Dead-letter envelope whose payload has no `planId` → logged
  only, nothing written, no throw; payload with a `planId` but invalid
  `techStack` → plan failed with `DEAD_LETTERED_PLAN_MESSAGE` and one `error`
  event ·
  `apps/plan-generation-worker/src/features/plans/worker/plan-job-consumer.test.ts`
- **TP14** (R4) `markPlanAsCompletedWhileRunning` and
  `markPlanAsFailedIfNotFinished` both throw (Postgres drops after the claim) →
  outcome `failed`, no throw, no `completed` event, exactly one `error` event ·
  `apps/plan-generation-worker/src/features/plans/worker/plan-job-processor.test.ts`
- **TP15** (R7, E1) Postgres repository: plan `running` with
  `worker_id = 'plan-0'` claimed by `plan-1` → `'started'`, row holds `plan-1`
  (skips without Postgres) ·
  `apps/plan-generation-worker/src/features/plans/worker/plan-job-repository.integration.test.ts`
- **TP16** (R8, E4) `OpenRouterChatModelWithRequestTimeout.stream` against a
  local server that sends one SSE delta then stalls → the first chunk arrives,
  then iteration rejects with a timeout/abort error ·
  `apps/plan-generation-worker/src/features/plans/query-intelligence/model.test.ts`
- **TP17** (R1) `createConsumer` whose first `start()` rejects →
  `startPlanJobConsumer` rejects, and the next call builds a second consumer
  that starts ·
  `apps/plan-generation-worker/src/features/plans/worker/plan-job-consumer.test.ts`

For TP10, `startPlanJobConsumer` gets an optional `createConsumer` parameter
(production default `(options) => new RedisStreamJobConsumer(options)`), so the
test observes the options without Redis. Its type is
`(options: JobConsumerOptions<PlanGenerateJobPayload>) => { start(): Promise<void>; stop(): Promise<void> }`
(a `RedisStreamJobConsumer` satisfies it).

## Out of scope

- The design-doc LLM in
  `apps/plan-generation-worker/src/features/plans/design-plan-generation/design-document-generator.ts`
  (not owned). It does not use `createQueryModel()`, so it gets no timeout here
  — see Q1.
- Plan event streams / SSE resume for plans (plans keep pub/sub + WebSocket).
- Moving the backend producer to `stream:jobs:plan` — spec 13. Draining old
  `plans:requests` items — spec 16. Stale `running` plans — spec 16 reaper.

## Open questions

- **Q1** Should the design-doc model also get the 30 s default timeout? —
  default: yes, in a follow-up that owns `design/**` (spec 99 or a later
  feature); a long design doc may need 90 s — blocks: nothing.
- **Q2** Spec 00 rewires `apps/plan-generation-worker/src/index.ts` to call
  `startPlanJobConsumer()`; if it still imports `./features/plans/worker` for
  its side effect, the legacy loop would start twice while only spec 00 is
  merged. — default: spec 00 imports `plan-job-consumer` directly; this spec
  removes the side effect from `worker/index.ts` either way — blocks: nothing.
- **Q3** (edge-case-finder) Two attempts can run one plan at once when lease
  extension fails longer than `PLAN_JOB_RECLAIM_IDLE_MS`: the claim allows
  `running → running` without a `worker_id` check, so both stream into the same
  socket. Add `AND worker_id = $workerId` to the `…WhileRunning` updates? —
  default: no in this spec (depends on spec 01 lease behaviour); revisit in spec
  99 — blocks: nothing.
- **Q4** (edge-case-finder) A model timeout stores LangChain's raw abort text in
  `prompt_plan.error_message` and the client error event. Map timeouts to a
  friendly message like `DEAD_LETTERED_PLAN_MESSAGE`? — default: keep raw text
  (today's behaviour) — blocks: nothing.
- **Q5** (edge-case-finder) The claim fallback SELECT has no rule for a row in
  `saved` (or any status other than queued/assigned/running/completed/failed). —
  default: throw `PermanentJobFailure` so the job dead-letters without retries —
  blocks: nothing (untested until decided).
- **Q6** (edge-case-finder) `validation.ts:102` / `meaning.ts:146` catch "failed
  to parse" errors; a timeout must not be swallowed there into an invalid-query
  result. Testing it needs a model seam in those modules, which the spec does
  not name. — default: executor checks those catch blocks rethrow non-parse
  errors; no test here — blocks: nothing.

## Verification

```
bun test apps/plan-generation-worker
bunx turbo run check-types --filter=plan-generation-worker
docker compose up -d postgres && bun test apps/plan-generation-worker/src/features/plans/worker/plan-job-repository.integration.test.ts
bunx turbo run lint --filter='!mobile' && bun run format:check && bunx turbo run check-types --filter='!mobile' && bun test && bunx turbo run build --filter='!mobile'
bash .claude/scripts/repo-checks.sh .claude/worktrees/001-architecture-revamp-15 <base-sha>
```

Bun services have no lint script, so lint does not cover planGeneration; say so
in the report.

## How to write the code (beginner-friendly rules for this spec)

Follow `../coding-style.md`, and write it so a first-year student building their
first project can read it top to bottom. For this spec in particular:

- `runPlanJob` reads like a recipe: numbered `// Step N:` comments, one stage
  per step, early `return` for the replay case.
- Each repository method is one SQL statement with a comment naming the allowed
  status change (`// queued/assigned/running → running`).
- The timeout subclass is the only class here; keep it under 30 lines with a
  header comment explaining _why_ a subclass (so every existing call site gets
  the timeout without being edited).
- Do not add retries inside the worker; retries belong to the durable queue. Say
  so in a comment where a stage error is caught.
- Long descriptive names (`markPlanAsRunningIfStillWaiting`,
  `buildPlanWorkerJobFromEnvelope`).

## Learning note

Write `docs/learn/15-plan-worker-on-a-durable-queue.md`: BLPOP vs consumer
groups (ASCII picture of a message moving from "pending" to "acknowledged"),
what "idempotent replay" means with the `prompt_plan` status ladder
`queued → running → completed/failed`, why stage failures are not retried, how
the 30 s model timeout is attached, and how to try it: start the worker, enqueue
a plan, kill the worker mid-plan, restart it, watch the plan finish.
