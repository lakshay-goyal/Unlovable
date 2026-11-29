# Spec 16 — Orchestrators as maintenance services

Feature: 001-architecture-revamp · Task: T16 · Tier: standard · P: P6,P7 ·
Depends: T00

## Problem

Both orchestrators exist to move jobs from a request list to a worker list, and
that hop loses jobs:

- `QueueRouter.routeJob` pops a request with `BLPOP`, then pushes it to the
  worker list; if the push fails the `catch` logs and moves on — the job is gone
  (`packages/durable-job-runtime/src/index.ts:200-254`). Used by
  `apps/code-generation-events-gateway/src/queue-router.ts:21-49` and
  `apps/plan-events-gateway/src/index.ts:43-93`.
- Nothing ever fails a row that is stuck: a `prompt_plan`, `code_generation`,
  `turn` or `preview_session` left `running`/`creating` by a crashed worker
  spins forever on the client (`docs/architecture-revamp.html` § "Jobs are lost
  on crash": "no reaper").
- After wave 1 the backend writes durable jobs directly to `stream:jobs:plan` /
  `stream:jobs:codegen` (spec 13, spec 11), so the router hop is no longer
  needed — but items already sitting in the old lists at deploy time would be
  stranded.
- Dead-lettered jobs (spec 01 writes `<stream>:dead`) are invisible unless
  something counts them.
- `apps/plan-events-gateway/src/index.ts` is one 199-line file doing config,
  registry, subscriber, router and server.

The WebSocket servers stay: mobile reads plan and codegen events through them
(`apps/mobile/src/features/plans/plan-execution-screen.tsx:151`,
`apps/mobile/src/features/code-generation/project-status-screen.tsx:200`), and
workers keep publishing on `plans:events` / `codegen:events` (D12).

When this task is done: neither orchestrator routes jobs; on every boot each
drains its legacy lists once; a reaper fails stuck rows (publishing the matching
events); a monitor reports dead-letter counts on `/health`; the plan
orchestrator has the same file layout as the codegen orchestrator.

## Requirements

- **R1** (P6) The codegen orchestrator and the plan orchestrator shall no longer
  start a `QueueRouter`; their WebSocket servers, socket registries and pub/sub
  event subscribers shall keep their current behaviour, paths and log stages.
- **R2** (P6) When the plan orchestrator boots, it shall pop every item left in
  `plans:requests` and `plans:workers` and enqueue each as a durable
  `plan.generate` job on `stream:jobs:plan` with the same `jobId`, logging
  `orchestrator.legacy_drain.plan_requeued` per job.
- **R3** (P6) When the codegen orchestrator boots, it shall pop every item left
  in `codegen:requests` and `codegen:workers`, mark each referenced
  `code_generation` row `failed` with
  `This request was queued before an upgrade. Please approve the plan again.`
  (only from `queued`/`assigned`/`running`), and publish a legacy `error` event
  for each row that moved.
- **R4** (P6) When the codegen orchestrator boots, it shall pop every item left
  in `codegen:restore` and drop it with the log
  `codegen.orchestrator.legacy_drain.restore_dropped`.
- **R5** (P6) If a legacy item cannot be parsed or enqueued, then the
  orchestrator shall log `<service>.legacy_drain.item_failed`, continue with the
  next item, and still finish booting.
- **R6** (P6) While running, the codegen orchestrator shall every 60 s fail
  turns that are `running` with `started_at` older than 45 min or `queued` with
  `created_at` older than 45 min, with reason `stale_job` and message
  `This request took too long and was stopped. Please try again.`, and publish a
  `turn_failed` project event for each turn that moved.
- **R7** (P6) When the reaper fails a stale turn that has a
  `code_generation_id`, the codegen orchestrator shall also fail that
  `code_generation` row (only from `queued`/`assigned`/`running`) and publish a
  legacy `error` event.
- **R8** (P6) While running, the codegen orchestrator shall every 60 s fail
  legacy `code_generation` rows without a turn that are
  `queued`/`assigned`/`running` with `updated_at` older than 45 min, and
  `preview_session` rows that are `creating` with `updated_at` older than 20
  min, publishing a legacy `error` event and a `preview_failed` project event
  respectively for each row that moved.
- **R9** (P6) While running, the plan orchestrator shall every 60 s fail
  `prompt_plan` rows that are `queued`/`assigned`/`running` with `updated_at`
  older than 15 min and publish one plan `error` event per row that moved.
- **R10** (P6) Every reaper update shall be conditional
  (`WHERE status IN (…) AND <timestamp> < cutoff … RETURNING`), so only rows
  that actually moved publish events, and a row finished by a worker in the
  meantime is untouched.
- **R11** (P7) While running, each orchestrator shall every 5 min read `XLEN` of
  the dead-letter streams it watches, log `<service>.dead_letters.present`
  (warn) when any count is above zero, and return the latest counts on
  `GET /health` as `{ ok: true, deadLetterCounts: { "<stream>:dead": n } }`.
- **R12** (P6) If one reaper or monitor pass throws, then the orchestrator shall
  log `<service>.reaper.pass_failed` (or `.dead_letters.pass_failed`) and run
  the next pass on schedule.

## Decisions

- **Why the thresholds are long.** The LLM total timeout is 10 min
  (`LLM_TOTAL_TIMEOUT_MS`, spec 00 § H) and spec 05 allows up to 2
  continuations, so a healthy create or edit stream can last ~30 min before the
  worker itself fails it. 45 min for turns and codegen rows leaves a margin so
  the reaper never races a healthy job. Preview creation (install + start +
  probe ≈ 3 + 2 min) gets 20 min. Plans make three short LLM calls with 30 s
  timeouts (spec 15), so 15 min is generous.
- **Use `updated_at` for legacy rows and previews, `started_at` / `created_at`
  for turns.** Turns have no heartbeat column; their workers write `started_at`
  once. Legacy rows and preview sessions get `updated_at` on every status write.
- **Drain on every boot.** Draining is idempotent: an empty list costs one
  `BLPOP` with a 1 s timeout. Running it on every boot (not a one-off script)
  means a rolling deploy where an old backend briefly pushed to a list is still
  covered.
- **Legacy codegen requests are failed, not converted.** They carry no
  `projectId`/`turnId`, and creating projects belongs to the backend (spec 13).
  The user re-approves; the message says so.
- **Two reapers, one per orchestrator,** so each service only touches its own
  pipeline's tables. Running the same reaper on two replicas is harmless because
  updates are conditional (R10).
- **Thresholds and intervals are constants in each orchestrator's `config.ts`**,
  not env — workflow "Wave-1 rules".
- **WebSocket fan-out untouched.** Only job routing is removed (D12).
- Database and event writers are injected so the reapers test with fakes;
  `@repo/database` and `drizzle-orm` were added to both orchestrators by spec 00
  § K.

## Contracts

Shared shapes (`JobQueueProducer`, `JobEventStreamWriter`, `RedisCommandClient`,
`ProjectStreamEvent`, `PlanGenerateJobPayload`, queue/stream constants,
`buildDeadLetterStreamKey`, `buildProjectEventStreamKey`,
`buildCodegenEventStreamKey`, `PROJECT_EVENTS_CHANNEL`,
`CODEGEN_EVENTS_CHANNEL`) come from spec 00. New shapes:

```ts
// apps/code-generation-events-gateway/src/generation-events-gateway-config.ts (additions)
export const CODEGEN_REAPER_INTERVAL_MS = 60_000;
export const STALE_TURN_AFTER_MS = 45 * 60_000;
export const STALE_LEGACY_CODE_GENERATION_AFTER_MS = 45 * 60_000;
export const STALE_PREVIEW_CREATION_AFTER_MS = 20 * 60_000;
export const DEAD_LETTER_MONITOR_INTERVAL_MS = 5 * 60_000;
export const WATCHED_DEAD_LETTER_STREAMS = [
  buildDeadLetterStreamKey(CODEGEN_JOBS_STREAM),
  buildDeadLetterStreamKey(PREVIEW_JOBS_STREAM),
];
export const STALE_JOB_MESSAGE =
  'This request took too long and was stopped. Please try again.';
export const PREVIEW_CREATION_STALE_MESSAGE =
  'The preview took too long to start and was stopped. Open the project again to retry.';
export const LEGACY_QUEUED_REQUEST_MESSAGE =
  'This request was queued before an upgrade. Please approve the plan again.';

// apps/plan-events-gateway/src/generation-events-gateway-config.ts (new)
export const port = Number(process.env.PLAN_ORCHESTRATOR_PORT ?? 3003); // moved from index.ts:21-24
export const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
export const redisRetryMs = Number(process.env.REDIS_RETRY_MS ?? 2_000);
export const PLAN_REAPER_INTERVAL_MS = 60_000;
export const STALE_PLAN_AFTER_MS = 15 * 60_000;
export const DEAD_LETTER_MONITOR_INTERVAL_MS = 5 * 60_000;
export const WATCHED_DEAD_LETTER_STREAMS = [
  buildDeadLetterStreamKey(PLAN_JOBS_STREAM),
];
export const STALE_PLAN_MESSAGE =
  'This plan took too long and was stopped. Please try again.';

// Legacy list access (both orchestrators) — the existing RedisJsonClient already has blockingPopJson
export type LegacyListReader = {
  blockingPopJson<TValue>(
    queue: string,
    timeoutSeconds?: number
  ): Promise<TValue | null>;
};

// apps/code-generation-events-gateway/src/maintenance/stale-codegen-rows.repository.ts
export type StaleTurnRow = {
  turnId: string;
  projectId: string;
  codeGenerationId: string | null;
};
export type FailedCodeGenerationRow = {
  codeGenerationId: string;
  jobId: string | null;
  planId: string;
};
export type FailedPreviewSessionRow = {
  sessionId: string;
  projectId: string;
  revisionId: string | null;
};
export interface StaleCodegenRowsRepository {
  failStaleTurns(input: {
    startedBefore: Date;
    queuedBefore: Date;
    message: string;
  }): Promise<StaleTurnRow[]>;
  failCodeGenerationIfActive(input: {
    codeGenerationId: string;
    message: string;
  }): Promise<FailedCodeGenerationRow | null>;
  failStaleLegacyCodeGenerations(input: {
    updatedBefore: Date;
    message: string;
  }): Promise<FailedCodeGenerationRow[]>;
  failStalePreviewCreations(input: {
    updatedBefore: Date;
    message: string;
  }): Promise<FailedPreviewSessionRow[]>;
}
export class PostgresStaleCodegenRowsRepository implements StaleCodegenRowsRepository {
  constructor(database = db);
}

// apps/code-generation-events-gateway/src/maintenance/stale-code-generation-recovery.ts
export class StaleCodeGenerationRecoveryTask {
  constructor(dependencies: {
    repository: StaleCodegenRowsRepository;
    eventWriter: JobEventStreamWriter;
    clock: Clock;
    log: PipelineLogger;
  });
  runOneReaperPass(): Promise<{
    turns: number;
    legacyCodeGenerations: number;
    previewSessions: number;
  }>;
}

// apps/plan-events-gateway/src/maintenance/stale-plan-rows.repository.ts + stale-plan-reaper.ts
export type FailedPlanRow = { planId: string; jobId: string | null };
export interface StalePlanRowsRepository {
  failStalePlans(input: {
    updatedBefore: Date;
    message: string;
  }): Promise<FailedPlanRow[]>;
}
export class StalePlanRecoveryTask {
  constructor(dependencies: {
    repository: StalePlanRowsRepository;
    publishPlanEvent(event: PlanStreamEvent): Promise<void>;
    clock: Clock;
    log: PipelineLogger;
  });
  runOneReaperPass(): Promise<{ plans: number }>;
}

// Both orchestrators: maintenance/dead-letter-monitor.ts
export class DeadLetterQueueMonitor {
  constructor(dependencies: {
    commandClient: RedisCommandClient;
    streamKeys: string[];
    log: PipelineLogger;
    serviceName: string;
  });
  checkDeadLetterCounts(): Promise<Record<string, number>>; // XLEN each key; missing key → 0
  getLatestCounts(): Record<string, number>;
}

// Both orchestrators: maintenance/legacy-list-drain.ts
export async function drainLegacyPlanLists(input: {
  listReader: LegacyListReader;
  planJobQueue: JobQueueProducer<PlanGenerateJobPayload>;
  log: PipelineLogger;
}): Promise<{ requeued: number; failed: number }>;
export async function drainLegacyCodegenLists(input: {
  listReader: LegacyListReader;
  repository: StaleCodegenRowsRepository;
  eventWriter: JobEventStreamWriter;
  log: PipelineLogger;
}): Promise<{
  failedRows: number;
  droppedRestores: number;
  unreadable: number;
}>;

// Small loop helper (each orchestrator has its own copy in maintenance/run-every.ts — ~20 lines, owned)
export function scheduleRecurringMaintenanceTask(input: {
  intervalMs: number;
  runOnce(): Promise<void>;
  onError(error: unknown): void;
}): { stop(): Promise<void> };
```

```sql
-- failStaleTurns (one statement, drizzle update … where … returning)
UPDATE turn SET status = 'failed', failure_reason = 'stale_job', error_message = $message, completed_at = now(), updated_at = now()
 WHERE (status = 'running' AND started_at < $startedBefore)
    OR (status = 'queued'  AND created_at < $queuedBefore)
RETURNING id, project_id, code_generation_id;

-- failCodeGenerationIfActive
UPDATE code_generation SET status = 'failed', error_message = $message, completed_at = now(), updated_at = now()
 WHERE id = $id AND status IN ('queued', 'assigned', 'running') RETURNING id, job_id, plan_id;

-- failStaleLegacyCodeGenerations
UPDATE code_generation SET status = 'failed', error_message = $message, completed_at = now(), updated_at = now()
 WHERE turn_id IS NULL AND status IN ('queued', 'assigned', 'running') AND updated_at < $updatedBefore
RETURNING id, job_id, plan_id;

-- failStalePreviewCreations
UPDATE preview_session SET status = 'failed', error_message = $message, ended_at = now(), updated_at = now()
 WHERE status = 'creating' AND updated_at < $updatedBefore RETURNING id, project_id, revision_id;

-- failStalePlans
UPDATE prompt_plan SET status = 'failed', error_message = $message, completed_at = now(), updated_at = now()
 WHERE status IN ('queued', 'assigned', 'running') AND updated_at < $updatedBefore RETURNING id, job_id;
```

Events published (shapes from spec 00 § B and
`packages/shared-types/src/index.ts:277-552`):

- Stale turn →
  `appendEvent({ streamKey: buildProjectEventStreamKey(projectId), pubSubChannel: PROJECT_EVENTS_CHANNEL, event: { type: 'turn_failed', projectId, turnId, reason: 'stale_job', message, createdAt } })`.
- Failed codegen row →
  `appendEvent({ streamKey: buildCodegenEventStreamKey(id), pubSubChannel: CODEGEN_EVENTS_CHANNEL, event: { type: 'error', jobId: jobId ?? '', codeGenerationId, planId, workerId: 'codegen-orchestrator-reaper', message, createdAt } })`.
- Stale preview → project `preview_failed` with `willRepair: false`.
- Stale plan → existing pub/sub
  `publishJson(PLAN_EVENTS_CHANNEL, { type: 'error', jobId: jobId ?? '', planId, workerId: 'plan-orchestrator-reaper', message, createdAt })`.
  Every publish is "safely": wrapped in `try/catch`, logged, never stops the
  pass.

`GET /health` (both):
`200 { ok: true, deadLetterCounts: Record<string, number> }` — adds a field,
keeps `ok`.

## Changes

Codegen orchestrator:

1. `apps/code-generation-events-gateway/src/queue-router.ts` — delete.
2. `apps/code-generation-events-gateway/src/generation-events-gateway-config.ts`
   — add the constants in Contracts; keep existing exports.
3. `apps/code-generation-events-gateway/src/maintenance/schedule-maintenance-task.ts`
   (new) — `setInterval` wrapper that skips a tick while the previous pass is
   still running (a boolean `isPassRunning`), catches errors into `onError`, and
   `stop()` clears the timer and awaits the running pass.
4. `apps/code-generation-events-gateway/src/maintenance/stale-codegen-rows.repository.ts`
   (new) — the four SQL statements above with drizzle
   (`update(...).set(...).where(and(...)).returning(...)`), one method each.
5. `apps/code-generation-events-gateway/src/maintenance/stale-code-generation-recovery.ts`
   (new) — `runOneReaperPass`:
   - Step 1: `now = clock.now()`; cutoffs `now − STALE_TURN_AFTER_MS` etc.
   - Step 2: `failStaleTurns` → for each row: publish `turn_failed`; if
     `codeGenerationId` → `failCodeGenerationIfActive` → if a row moved, publish
     legacy `error`.
   - Step 3: `failStaleLegacyCodeGenerations` → publish legacy `error` per row.
   - Step 4: `failStalePreviewCreations` → publish `preview_failed` per row.
   - Step 5: log `codegen.orchestrator.reaper.pass_completed` with the three
     counts (info only when a count > 0, else debug); return counts.
6. `apps/code-generation-events-gateway/src/maintenance/dead-letter-monitor.ts`
   (new) — `XLEN <key>` per watched stream via
   `commandClient.send('XLEN', [key])`; `Number(reply)`; store in a `Map`; warn
   log when any > 0.
7. `apps/code-generation-events-gateway/src/maintenance/migrate-legacy-queued-jobs.ts`
   (new) — `drainLegacyCodegenLists`: for each of `CODEGEN_REQUEST_QUEUE`,
   `CODEGEN_WORKER_QUEUE`: loop
   `item = await listReader.blockingPopJson(queue, 1)` until `null`; item must
   have a string `codeGenerationId` (else count `unreadable`, log
   `codegen.orchestrator.legacy_drain.item_failed`);
   `failCodeGenerationIfActive({ codeGenerationId, message: LEGACY_QUEUED_REQUEST_MESSAGE })`
   → moved → publish legacy `error`. Then loop `CODEGEN_RESTORE_QUEUE` → log
   `codegen.orchestrator.legacy_drain.restore_dropped` with `codeGenerationId`.
   A safety cap of 10 000 items per list stops a runaway loop (constant
   `LEGACY_DRAIN_MAX_ITEMS_PER_LIST`). Errors per item are caught and counted.
8. `apps/code-generation-events-gateway/src/maintenance/start-gateway-maintenance.ts`
   (new) — `startCodeGenerationGatewayMaintenance(dependencies?)`: Step 1 drain
   (await; boot continues even if it throws — catch + log); Step 2
   `scheduleRecurringMaintenanceTask` reaper; Step 3
   `scheduleRecurringMaintenanceTask` dead-letter monitor (first check
   immediately). Returns `{ stop }`. Production dependencies:
   `new PostgresStaleCodegenRowsRepository()`,
   `createJobEventStreamWriter(redisUrl)`, `createRedisCommandClient(redisUrl)`,
   `createRedisJsonClient(redisUrl)` as list reader, `systemClock`,
   `logGenerationPipelineEvent`.
9. `apps/code-generation-events-gateway/src/generation-events-websocket-server.ts`
   — `/health` returns
   `Response.json({ ok: true, deadLetterCounts: getDeadLetterCounts() })` where
   `getDeadLetterCounts` is passed into `startServer(options)` (default
   `() => ({})`). Nothing else changes.
10. `apps/code-generation-events-gateway/src/index.ts` — keep the spec 00
    secrets call; start `eventSubscriber` and `startServer`; replace
    `queueRouter.start()` with `startCodeGenerationGatewayMaintenance()`; on
    `SIGTERM`/`SIGINT` await `maintenance.stop()` then exit.
11. `apps/code-generation-events-gateway/src/maintenance/__test-helpers__/in-memory-stale-codegen-rows.repository.ts`
    (new) and `fake-legacy-list-reader.ts` (new) — arrays/maps with the same
    conditional rules.

Plan orchestrator (split of `index.ts:1-199`, behaviour preserved line for
line): 12. `apps/plan-events-gateway/src/generation-events-gateway-config.ts`
(new) — from `index.ts:19-24` plus the constants in Contracts. 13.
`apps/plan-events-gateway/src/job-event-websocket-registry.ts` (new) — from
`index.ts:26-41`. 14.
`apps/plan-events-gateway/src/worker-events-redis-subscriber.ts` (new) — from
`index.ts:95-104`. 15.
`apps/plan-events-gateway/src/generation-events-websocket-server.ts` (new) —
from `index.ts:109-196`, exporting `startServer({ getDeadLetterCounts })`, same
log stages (`orchestrator.websocket.*`, `orchestrator.health.request`). 16.
`apps/plan-events-gateway/src/maintenance/{run-every,stale-plan-rows.repository,stale-plan-reaper,dead-letter-monitor,legacy-list-drain,start-maintenance}.ts`
(new) — as in Contracts; `drainLegacyPlanLists` pops `PLAN_REQUEST_QUEUE` then
`PLAN_WORKER_QUEUE`; each item must have a non-empty string `jobId` and its
`{ kind: 'plan.generate', planId, userId, prompt, techStack, mode, createdAt }`
must pass `parsePlanJobPayload` from `@repo/service-integrations/plans` (else
`item_failed`, counted `failed`, nothing enqueued — E14); enqueues
`{ jobId: item.jobId, payload: { kind: 'plan.generate', planId, userId, prompt, techStack, mode, createdAt } }`
on the injected `planJobQueue` (production:
`new RedisStreamJobQueue({ redisUrl, streamKey: PLAN_JOBS_STREAM, defaultDeduplicateForSeconds: JOB_DEDUPLICATE_SECONDS })`);
a `duplicate` result is logged and counted as requeued. Plan reaper publishes
through the existing
`createRedisJsonClient(redisUrl).publishJson(PLAN_EVENTS_CHANNEL, …)` wrapped in
a `publishPlanEventSafely` function. 17. `apps/plan-events-gateway/src/index.ts`
— rewritten to ~20 lines: secrets call (from spec 00),
`eventSubscriber.start()`, `startServer`, `startPlanGatewayMaintenance()`,
shutdown handler. No `QueueRouter` import. 18.
`apps/plan-events-gateway/src/maintenance/__test-helpers__/in-memory-stale-plan-rows.repository.ts`,
`fake-legacy-list-reader.ts` (new).

Tests (new): 19.
`apps/code-generation-events-gateway/src/maintenance/stale-codegen-reaper.test.ts`,
`legacy-list-drain.test.ts`, `dead-letter-monitor.test.ts`, `run-every.test.ts`,
`stale-codegen-rows.repository.integration.test.ts`. 20.
`apps/plan-events-gateway/src/maintenance/stale-plan-reaper.test.ts`,
`legacy-list-drain.test.ts`, `stale-plan-rows.repository.integration.test.ts`;
`apps/plan-events-gateway/src/server.test.ts` (health shape + 404 path).

Docs: 21. `docs/learn/16-orchestrators-reaper-and-drain.md` (new).

## Edge cases

- **E1** Turn `running` for 44 min → untouched; 46 min → failed (R6).
- **E2** Worker completes the turn a moment before the reaper's UPDATE →
  `RETURNING` has no row, no event (R10).
- **E3** Stale turn without a codegen row (edit turn) → only `turn_failed`
  published (R7).
- **E4** Stale turn whose codegen row already `completed` → codegen row
  untouched, no legacy error (R7, R10).
- **E5** Two orchestrator replicas run the reaper together → each row moves
  once, one event per row (R10).
- **E6** Legacy list empty → drain returns zeros after one 1 s pop per list (R2,
  R3, R4).
- **E7** Legacy item is not valid JSON / missing fields → counted unreadable,
  drain continues, boot continues (R5).
- **E8** Durable enqueue fails (Redis stream error) during plan drain → item
  logged as failed (it is already popped — logged with `jobId` and `planId` so
  it can be traced; the reaper later fails the stuck plan row) (R5, R9).
- **E9** Dead-letter stream does not exist → `XLEN` returns 0 → count 0, no
  warning (R11).
- **E10** Redis down during the monitor pass → `.dead_letters.pass_failed`
  logged, `/health` keeps the last counts (R12).
- **E11** Database down during a reaper pass → `.reaper.pass_failed`, next pass
  in 60 s (R12).
- **E12** A pass takes longer than the interval → the next tick is skipped,
  never two passes at once (R12).
- **E13** `blockingPopJson` throws `SyntaxError` (corrupt JSON — the item is
  already off the list) → counted unreadable/failed, `item_failed` logged, the
  drain keeps popping the same list and the next lists (R5).
- **E14** Plan item passes `typeof` checks but not the job schema
  (`techStack: 'angular'`, `planId: ''`) → `item_failed`, counted `failed`,
  nothing enqueued, so the consumer never dead-letters it (R2, R5).
- **E15** `blockingPopJson` rejects with a non-`SyntaxError` (Redis down) → that
  list stops after the first failure with one `item_failed` log; the drain moves
  to the next list and resolves, so boot is not held by the 10 000-item cap (R5,
  R12).
- **E16** A repository call for one row's follow-up
  (`failCodeGenerationIfActive`) throws → logged with the `turnId`; the other
  rows' `turn_failed` events are still published and steps 3–4 still run (the
  rows already moved, so a later pass could never recover their events) (R6, R7,
  R12).
- **E17** An event publish rejects → logged, the pass continues with the next
  row and returns the true counts (Contracts "safely") (R6, R8, R9).

## Test plan

- **TP01** (R6, E1) Reaper with a fake clock: turns running 44 min and 46 min,
  queued 46 min → the 46-min ones failed with `stale_job` and one `turn_failed`
  per moved turn on the project stream ·
  `apps/code-generation-events-gateway/src/maintenance/stale-codegen-reaper.test.ts`
- **TP02** (R7, E3, E4) Stale create turn with an active codegen row → legacy
  `error` on the codegen stream; with a completed codegen row → no legacy event;
  edit turn → only `turn_failed` ·
  `apps/code-generation-events-gateway/src/maintenance/stale-codegen-reaper.test.ts`
- **TP03** (R8) Legacy codegen row (no turn) updated 46 min ago and preview
  session creating 21 min ago → both failed, one legacy `error` and one
  `preview_failed` (`willRepair: false`) ·
  `apps/code-generation-events-gateway/src/maintenance/stale-codegen-reaper.test.ts`
- **TP04** (R10, E2, E5) Repository fake reports a row as already completed when
  the pass runs → no event; running the pass twice publishes each event once ·
  `apps/code-generation-events-gateway/src/maintenance/stale-codegen-reaper.test.ts`
- **TP05** (R10) Postgres: the four conditional updates move only rows matching
  status and age (skips without Postgres) ·
  `apps/code-generation-events-gateway/src/maintenance/stale-codegen-rows.repository.integration.test.ts`
- **TP06** (R3, R4, R5, E6, E7) Fake lists with two codegen requests (one row
  active, one completed), one unreadable item and one restore → one row failed
  with the upgrade message, one legacy event, `droppedRestores` 1, `unreadable`
  1 ·
  `apps/code-generation-events-gateway/src/maintenance/legacy-list-drain.test.ts`
- **TP07** (R2, R5, E8) Plan lists with two valid jobs and one whose enqueue
  throws → two durable jobs with original `jobId`s and `kind: 'plan.generate'`,
  `failed` 1, no throw ·
  `apps/plan-events-gateway/src/maintenance/legacy-list-drain.test.ts`
- **TP08** (R9) Plan reaper with fake clock: plans updated 14 and 16 min ago →
  only the older failed and one plan `error` event with
  `workerId: 'plan-orchestrator-reaper'` ·
  `apps/plan-events-gateway/src/maintenance/stale-plan-reaper.test.ts`
- **TP09** (R9, R10) Postgres: stale plan update ignores `completed` rows (skips
  without Postgres) ·
  `apps/plan-events-gateway/src/maintenance/stale-plan-rows.repository.integration.test.ts`
- **TP10** (R11, E9) Monitor with a fake command client answering 3 for the
  codegen dead stream and 0 for preview → counts map, one warn log observed
  through an in-test log collector ·
  `apps/code-generation-events-gateway/src/maintenance/dead-letter-monitor.test.ts`
- **TP11** (R12, E10, E11, E12) `scheduleRecurringMaintenanceTask` with a
  failing `runOnce` reports to `onError` and keeps ticking; a slow pass makes
  the next tick skip (driven by a manual timer scheduler) ·
  `apps/code-generation-events-gateway/src/maintenance/run-every.test.ts`
- **TP12** (R1, R11) Plan orchestrator server: `/health` returns
  `{ ok: true, deadLetterCounts }` from the injected getter, unknown path 404,
  missing WebSocket credentials 400 ·
  `apps/plan-events-gateway/src/server.test.ts`

- **TP13** (R2, R5, E14) Plan item with `techStack: 'angular'` and one with
  `planId: ''` → `failed` 2, nothing enqueued, `item_failed` logged ·
  `apps/plan-events-gateway/src/maintenance/legacy-list-drain.test.ts`
- **TP14** (R5, E13) Reader throws `SyntaxError` for one item between valid ones
  → valid items still handled, one counted unreadable/failed ·
  `apps/code-generation-events-gateway/src/maintenance/legacy-list-drain.test.ts`,
  `apps/plan-events-gateway/src/maintenance/legacy-list-drain.test.ts`
- **TP15** (R5, R12, E15) Reader that always rejects with
  `Error('connection closed')` → drain resolves with exactly one `item_failed`
  per list · both `legacy-list-drain.test.ts`
- **TP16** (R6, R7, R12, E16) Three stale create turns;
  `failCodeGenerationIfActive` throws for the first → three `turn_failed`, the
  other two codegen rows failed, a stale preview in the same pass still failed ·
  `apps/code-generation-events-gateway/src/maintenance/stale-codegen-reaper.test.ts`
- **TP17** (R6, R8, R9, E17) First event publish rejects → the pass resolves,
  later rows' events published, counts include every moved row ·
  `apps/code-generation-events-gateway/src/maintenance/stale-codegen-reaper.test.ts`,
  `apps/plan-events-gateway/src/maintenance/stale-plan-reaper.test.ts`

`run-every.ts` accepts an optional `scheduler`
(`{ setInterval, clearInterval }`, production default the globals) so TP11 needs
no wall-clock sleeps.

## Out of scope

- Retiring the WebSocket servers (Open question in `decisions.md`; mobile still
  uses them).
- Re-driving dead-lettered jobs (manual `XRANGE` + re-enqueue for now; a CLI
  could come later).
- Reaping `paused`/`ready` previews — spec 09's sweeper owns idle sandboxes.
- Deleting `QueueRouter` from `packages/durable-job-runtime` — spec 99 (other
  wave-1 worktrees may still compile against it).

## Open questions

- **Q1** Should a dead-lettered codegen/preview job also be reflected on its row
  by the monitor? — default: no; the consumer's `onJobDeadLettered` (specs
  06/08/15) already marks the row; the monitor only counts — blocks: nothing.
- **Q2** Turn stale threshold 45 min assumes spec 05's limits (10 min total × 3
  calls). — default: keep 45 min; if spec 05 changes its limits, adjust
  `STALE_TURN_AFTER_MS` in one place — blocks: R6.

- **Q3** A legacy plan item requeued at boot whose `prompt_plan.updated_at` is
  already > 15 min old is failed by the first reaper pass, then the worker's
  unconditional `markRunning`/`markCompleted`
  (`apps/plan-generation-worker/src/features/plans/worker/repository.ts:22-53`)
  flips it back. Should the drain bump `updated_at` (new repository method) or
  set the row to `queued`? — default: none in this spec; spec 15 owns worker
  writes — blocks: nothing (edge-case-finder #1).
- **Q4** Legacy codegen worker writes
  (`apps/code-generation-worker/src/features/code-generation/repository.ts:59-82`)
  are unconditional, so a reaped/drained row can go `failed` → `completed`. Make
  them `WHERE status IN ('running')`? — default: out of scope (spec 99 retires
  the legacy worker) — blocks: nothing (edge-case-finder #7).
- **Q5** Shutdown during the boot drain or a hung reaper pass: should
  `startCodeGenerationGatewayMaintenance` expose `stop` before the drain
  finishes and should `stop()` have a grace timeout? — default: no requirement
  yet — blocks: nothing (edge-case-finder #8).

## Verification

```
bun test apps/code-generation-events-gateway apps/plan-events-gateway
bunx turbo run check-types --filter=code-generation-events-gateway --filter=plan-events-gateway
docker compose up -d postgres redis && bun test apps/code-generation-events-gateway apps/plan-events-gateway
bunx turbo run lint --filter='!mobile' && bun run format:check && bunx turbo run check-types --filter='!mobile' && bun test && bunx turbo run build --filter='!mobile'
bash .claude/scripts/repo-checks.sh .claude/worktrees/001-architecture-revamp-16 <base-sha>
```

Bun services have no lint script, so lint does not cover the orchestrators.
Manual: `redis-cli RPUSH plans:requests '<legacy job json>'`, start the plan
orchestrator, see `orchestrator.legacy_drain.plan_requeued` and
`XLEN stream:jobs:plan` = 1.

## How to write the code (beginner-friendly rules for this spec)

Follow `../coding-style.md`, and write it so a first-year student building their
first project can read it top to bottom. For this spec in particular:

- One reaper pass is a numbered list of steps; each step is one repository call
  followed by a plain `for (const row of rows)` loop that publishes events.
- Every SQL statement gets a comment saying, in words, which rows it moves and
  why the `WHERE` makes it safe to run on two replicas.
- Put the "why 45 minutes" explanation as a comment next to the constant.
- The plan orchestrator split must be a move, not a rewrite: copy blocks, keep
  log stage names, change only imports.
- Long descriptive names (`failStalePreviewCreations`,
  `drainLegacyCodegenLists`, `publishPlanEventSafely`).

## Learning note

Write `docs/learn/16-orchestrators-reaper-and-drain.md`: what a "reaper" is and
why conditional `UPDATE … RETURNING` makes it safe (timeline of a worker and the
reaper racing), why the old router hop lost jobs (ASCII of BLPOP → crash →
gone), what a dead-letter stream is and how to inspect it
(`redis-cli XRANGE stream:jobs:codegen:dead - +`), how the boot-time drain moves
old list items, and how to try it: insert a `running` turn with an old
`started_at`, wait one minute, watch `turn_failed` arrive on the project SSE.
