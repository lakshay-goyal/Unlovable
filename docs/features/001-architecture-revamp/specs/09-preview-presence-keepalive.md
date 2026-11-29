# Spec 09 — Preview presence, keep-alive and idle sweeper

Feature: 001-architecture-revamp · Task: T09 · Tier: deep · P: P3,P6 · Depends:
T00

## Problem

Today a sandbox stays alive only because the browser calls
`POST /sandbox/heartbeat` on the codeGeneration control server, which
immediately calls `Sandbox.setTimeout(record.sandboxId, 180 s)`
(`apps/code-generation-worker/src/features/code-generation/sandbox-control-server.ts:144-198`,
timeout from `features/codegen/config.ts:24-26`). Every heartbeat is an E2B
round-trip on the request path. When the heartbeats stop, E2B **kills** the
sandbox (default lifecycle), so a user who steps away for a coffee comes back to
a dead preview and a full re-create. If E2B reports the sandbox missing, the
control server marks the row `failed` (`:176-188`) and the web client stops
forever. The heartbeat is tied to one `code_generation` row, not to the project,
so it cannot follow a project across edits. Mobile kills the sandbox on unmount
(`apps/mobile/src/app/preview.tsx:117-121` → `handleSandboxStop` `:200-241`).

When this task is done, presence is a cheap database timestamp
(`preview_session.last_heartbeat_at`, written by spec 12 and by this spec's
control server). A background **keep-alive loop** extends the E2B timeout only
for sessions whose user is present, lets absent sessions auto-pause (spec 08
creates sandboxes with `lifecycle.onTimeout = 'pause'`), records the pause, and
kills sandboxes that stayed paused for 24 hours. The legacy control-server
routes keep working for the current web and mobile clients, now mapped onto the
project's preview session, and a heartbeat for a paused preview asks the Preview
Manager to resume it (decisions.md D9).

## Requirements

- **R1** (P3) The keep-alive loop shall run one sweep every
  `previewKeepAliveIntervalMs`; while a sweep is still running it shall skip the
  next tick; when stopped it shall clear the timer and wait for the running
  sweep to finish.
- **R2** (P6) While a session is `creating` and has a sandbox, the sweep shall
  extend that sandbox's timeout by `previewSandboxIdleTimeoutMs`, because the
  server is still building it.
- **R3** (P3) While a session is `ready` and its `last_heartbeat_at` is within
  `previewPresenceWindowMs` of now, the sweep shall extend the sandbox timeout
  by `previewSandboxIdleTimeoutMs`; if E2B answers `missing`, then the sweep
  shall mark the session `stopped` and publish `preview_status` `stopped`.
- **R4** (P3) While a session is `ready` and its user is absent, the sweep shall
  not extend the timeout; when the last-seen time (`last_heartbeat_at`, else
  `ready_at`, else `updated_at`) is older than
  `previewSandboxIdleTimeoutMs + previewPresenceWindowMs`, the sweep shall read
  the sandbox state and mark the session `paused` (state `paused`), pause it
  explicitly then mark it `paused` (state `running`), or mark it `stopped`
  (state `missing`), publishing the matching `preview_status`.
- **R5** (P6) When a session has been `paused` for longer than
  `previewPausedKillAfterMs`, the sweep shall kill the sandbox (treating
  `missing` as success), mark the session `stopped` with `ended_at`, and publish
  `preview_status` `stopped`.
- **R6** (P3) While a session is `paused` and was paused less than
  `previewPausedKillAfterMs` ago, or is `ready`, absent and still inside the
  pause threshold, the sweep shall make no E2B call for it.
- **R7** (P6) If handling one session throws, then the sweep shall log
  `codegen.presence.sweep.session_failed` with the session id and continue with
  the next session.
- **R8** (P6) The control server shall keep today's request contract: token and
  code generation id from the `Authorization` header, query or JSON body; `400`
  when either is missing, `401` for an invalid token or a token that does not
  match the row, `404` when the row does not exist, CORS as today.
- **R9** (P3) When a valid heartbeat arrives for a code generation linked to a
  project, the control server shall set `last_heartbeat_at` on the project's
  active session; if there is no active session or it is `paused`, and the
  project has a HEAD revision, then it shall enqueue `preview.ensure` with
  reason `heartbeat_resume`, job id
  `buildPreviewEnsureJobId(projectId, headRevisionId)` and deduplication
  `PREVIEW_ENSURE_DEDUPLICATE_SECONDS`; it shall answer `200` with `success`,
  `sandboxId`, `timeoutMs = previewPresenceWindowMs` and the session `status`.
- **R10** (P6) When a valid heartbeat arrives for a code generation without a
  project (rows created before this feature), the control server shall behave as
  today: extend the row's sandbox by the legacy heartbeat timeout, answer
  `stopped: true` for a stopped row, answer `404` and mark the row failed when
  E2B no longer has the sandbox.
- **R11** (P2) When a valid stop request arrives for a code generation linked to
  a project, the control server shall kill the project's active session sandbox
  through the sandbox gateway (treating `missing` as success), mark the session
  `stopped`, set the legacy row's `sandbox_status` to `stopped`, and publish
  `preview_status` `stopped` plus the legacy `sandbox_status` `stopped`.
- **R12** (P6) When a valid stop request arrives for a code generation without a
  project, the control server shall behave as today (`Sandbox.kill`, row
  `stopped`).
- **R13** (P6) If enqueuing the resume job fails, then the heartbeat shall still
  answer `200` (presence was recorded) and log
  `codegen.presence.heartbeat.enqueue_failed`.

## Decisions

- Presence = database timestamp + E2B auto-pause; no E2B call on the heartbeat
  path — decisions.md D9.
- The sweep never resumes sandboxes; resuming is a Preview Manager job (spec 08)
  enqueued by heartbeats (this spec's control server, spec 12's backend
  endpoint). One component owns sandbox creation/resume — decisions.md D8.
- A paused session keeps the legacy row's `sandbox_status` at `ready`, because
  the current web client stops heartbeating forever once it sees `stopped`
  (`apps/web/features/playground/components/code-playground.tsx:560-563`);
  keeping the old status lets the returning user's heartbeat trigger a resume.
- The legacy path (rows with `project_id IS NULL`) keeps calling the `e2b`
  static methods directly through an injected `legacySandboxClient` (default:
  the `e2b` `Sandbox` class), so old rows behave exactly as today even before
  spec 08 merges. Project rows use the injected `SandboxGateway` (production
  default `createE2bSandboxGateway()`, spec 08).
- This spec does not import anything from `features/preview/` other than the
  spec 00 interface `sandbox-gateway.ts`; its small "mark legacy row stopped"
  helper duplicates spec 08's mirror on purpose (decisions.md D2).
- Every replica may run the loop (spec 00 Q2): extending a timeout twice or
  marking an already-paused session paused is harmless because writes are
  conditional.

Timeline for one user (defaults: heartbeat 30 s, presence window 90 s, sweep 30
s, idle timeout 5 min, kill after 24 h):

```
T            user closes the tab (last heartbeat)
≤ T+90 s     last sweep that still sees the user as present extends the sandbox to "now + 5 min"
≤ T+6.5 min  E2B pauses the sandbox (onTimeout = 'pause'); memory and files are kept
≤ T+7 min    sweep sees last-seen > 5 min + 90 s, reads state 'paused' → session 'paused'
user returns heartbeat → session paused → preview.ensure(heartbeat_resume) → spec 08 resumes (seconds)
pause + 24 h sweep kills the sandbox → session 'stopped'; next visit creates a fresh sandbox from HEAD
```

## Contracts

Shared shapes (`SandboxGateway`, `PreviewEnsureJobPayload`,
`ProjectStreamEvent`, `JobQueueProducer`, `Clock`, `serviceConfiguration`,
`buildPreviewEnsureJobId`, `PREVIEW_ENSURE_DEDUPLICATE_SECONDS`) are fixed in
spec 00. This spec introduces:

```ts
// apps/code-generation-worker/src/features/preview-presence/presence-constants.ts
export const PRESENCE_SWEEP_BATCH_SIZE = 500;
export const LEGACY_SANDBOX_HEARTBEAT_TIMEOUT_MS = 180_000; // same default as features/codegen/config.ts:24-26
export const PRESENCE_PAUSED_MESSAGE =
  'The preview was paused because nobody is viewing it.';
export const PRESENCE_STOPPED_MESSAGE = 'The preview sandbox stopped.';

// apps/code-generation-worker/src/features/preview-presence/presence-session-repository.ts
export type PresenceSessionRow = {
  id: string;
  projectId: string;
  userId: string;
  revisionId: string | null;
  sandboxId: string;
  status: 'creating' | 'ready' | 'paused';
  lastHeartbeatAt: Date | null;
  readyAt: Date | null;
  pausedAt: Date | null;
  updatedAt: Date;
};
export type ControlledCodeGenerationRow = {
  id: string;
  userId: string;
  planId: string;
  jobId: string | null;
  projectId: string | null;
  sandboxId: string | null;
  sandboxStatus: string | null;
};
export interface PresenceSessionRepository {
  listSessionsWithSandbox(limit: number): Promise<PresenceSessionRow[]>;
  markPreviewSessionPaused(input: {
    sessionId: string;
    pausedAt: Date;
  }): Promise<boolean>;
  markPreviewSessionStopped(input: {
    sessionId: string;
    endedAt: Date;
  }): Promise<boolean>;
  touchActivePreviewSessionHeartbeat(input: {
    projectId: string;
    now: Date;
  }): Promise<{
    id: string;
    status: 'creating' | 'ready' | 'paused';
    sandboxId: string | null;
    revisionId: string | null;
  } | null>;
  findActivePreviewSessionForProject(
    projectId: string
  ): Promise<{ id: string; sandboxId: string | null } | null>;
  findProjectHeadRevision(
    projectId: string
  ): Promise<{ userId: string; headRevisionId: string | null } | null>;
  findCodeGenerationForControlToken(
    codeGenerationId: string
  ): Promise<ControlledCodeGenerationRow | null>;
  findLatestCodeGenerationForProject(
    projectId: string
  ): Promise<{ id: string; jobId: string | null; planId: string } | null>;
  updateLegacyCodeGenerationSandboxState(input: {
    codeGenerationId: string;
    status?: CodeGenerationSandboxStatus;
    errorMessage?: string | null;
  }): Promise<void>;
}
export class PostgresPresenceSessionRepository implements PresenceSessionRepository {
  constructor(database = db);
}

// apps/code-generation-worker/src/features/preview-presence/keepalive-decision.ts (pure)
export type KeepAliveAction =
  | 'extend_because_server_is_building'
  | 'extend_because_user_is_present'
  | 'wait_for_automatic_pause'
  | 'check_whether_sandbox_paused'
  | 'kill_because_paused_too_long'
  | 'leave_paused_session_alone';
export function decideKeepAliveActionForSession(input: {
  session: PresenceSessionRow;
  now: Date;
  presenceWindowMs: number;
  sandboxIdleTimeoutMs: number;
  pausedKillAfterMs: number;
}): KeepAliveAction;

// apps/code-generation-worker/src/features/preview-presence/preview-keepalive-sweeper.ts
export class PreviewKeepAliveSweeper {
  constructor(dependencies: {
    presenceRepository: PresenceSessionRepository;
    sandboxGateway: SandboxGateway;
    publishProjectEventSafely: (event: ProjectStreamEvent) => Promise<void>;
    clock: Clock;
    configuration: Pick<
      ServiceConfiguration,
      | 'previewPresenceWindowMs'
      | 'previewSandboxIdleTimeoutMs'
      | 'previewPausedKillAfterMs'
    >;
  });
  runOneKeepAliveSweep(): Promise<{
    sessionsChecked: number;
    extended: number;
    paused: number;
    stopped: number;
    failed: number;
  }>;
}

// apps/code-generation-worker/src/features/preview-presence/preview-keepalive-loop.ts (replaces the spec 00 stub; same exports)
export class PreviewKeepAliveLoop {
  constructor(dependencies: {
    sweeper: Pick<PreviewKeepAliveSweeper, 'runOneKeepAliveSweep'>;
    intervalMs: number;
    setIntervalFunction?: (task: () => void, ms: number) => unknown; // tests pass a manual timer
    clearIntervalFunction?: (handle: unknown) => void;
  });
  start(): void;
  stop(): Promise<void>;
}
export function startPreviewKeepAliveLoop(): Promise<void>;
export function stopPreviewKeepAliveLoop(): Promise<void>;

// apps/code-generation-worker/src/features/code-generation/sandbox-control-server.ts (rewritten; startSandboxControlServer keeps its signature)
export type LegacySandboxClient = {
  setTimeout(
    sandboxId: string,
    timeoutMs: number,
    options: { requestTimeoutMs: number }
  ): Promise<void>;
  kill(
    sandboxId: string,
    options: { requestTimeoutMs: number }
  ): Promise<unknown>;
};
export type SandboxControlDependencies = {
  presenceRepository: PresenceSessionRepository;
  sandboxGateway: SandboxGateway;
  legacySandboxClient: LegacySandboxClient;
  previewJobQueue: JobQueueProducer<PreviewJobPayload>;
  verifyControlToken: typeof verifyCodeGenerationSandboxControlToken;
  publishProjectEventSafely: (event: ProjectStreamEvent) => Promise<void>;
  publishLegacyCodegenEventSafely: (
    event: CodeGenerationStreamEvent
  ) => Promise<void>;
  clock: Clock;
  previewPresenceWindowMs: number;
  allowedOrigins: string[];
};
export async function handleSandboxHeartbeatRequest(
  request: Request,
  dependencies: SandboxControlDependencies
): Promise<Response>;
export async function handleSandboxStopRequest(
  request: Request,
  dependencies: SandboxControlDependencies
): Promise<Response>;
export function startSandboxControlServer(): void;
```

Decision table (`decideKeepAliveActionForSession`;
`lastSeen = lastHeartbeatAt ?? readyAt ?? updatedAt`):

| status     | condition                                                                   | action                              |
| ---------- | --------------------------------------------------------------------------- | ----------------------------------- |
| `creating` | always                                                                      | `extend_because_server_is_building` |
| `ready`    | `now − lastHeartbeatAt ≤ presenceWindowMs` (and `lastHeartbeatAt` not null) | `extend_because_user_is_present`    |
| `ready`    | absent, `now − lastSeen ≤ sandboxIdleTimeoutMs + presenceWindowMs`          | `wait_for_automatic_pause`          |
| `ready`    | absent, `now − lastSeen > sandboxIdleTimeoutMs + presenceWindowMs`          | `check_whether_sandbox_paused`      |
| `paused`   | `now − (pausedAt ?? updatedAt) > pausedKillAfterMs`                         | `kill_because_paused_too_long`      |
| `paused`   | otherwise                                                                   | `leave_paused_session_alone`        |

Repository SQL (drizzle; writes set `updated_at = now`):

| Method                                   | SQL shape                                                                                                                                                                                                                                            |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `listSessionsWithSandbox`                | `SELECT id, project_id, user_id, revision_id, sandbox_id, status, last_heartbeat_at, ready_at, paused_at, updated_at FROM preview_session WHERE status IN ('creating','ready','paused') AND sandbox_id IS NOT NULL ORDER BY updated_at ASC LIMIT $1` |
| `markPreviewSessionPaused`               | `UPDATE preview_session SET status = 'paused', paused_at = $2 WHERE id = $1 AND status = 'ready' RETURNING id` → `true` when a row moved                                                                                                             |
| `markPreviewSessionStopped`              | `UPDATE … SET status = 'stopped', ended_at = $2 WHERE id = $1 AND status IN ('creating','ready','paused') RETURNING id`                                                                                                                              |
| `touchActivePreviewSessionHeartbeat`     | `UPDATE … SET last_heartbeat_at = $2 WHERE project_id = $1 AND status IN ('creating','ready','paused') RETURNING id, status, sandbox_id, revision_id`                                                                                                |
| `findActivePreviewSessionForProject`     | `SELECT id, sandbox_id … WHERE project_id = $1 AND status IN ('creating','ready','paused') LIMIT 1`                                                                                                                                                  |
| `findProjectHeadRevision`                | `SELECT user_id, head_revision_id FROM project WHERE id = $1`                                                                                                                                                                                        |
| `findCodeGenerationForControlToken`      | `SELECT id, user_id, plan_id, job_id, project_id, sandbox_id, sandbox_status FROM code_generation WHERE id = $1`                                                                                                                                     |
| `findLatestCodeGenerationForProject`     | `SELECT id, job_id, plan_id FROM code_generation WHERE project_id = $1 ORDER BY created_at DESC LIMIT 1`                                                                                                                                             |
| `updateLegacyCodeGenerationSandboxState` | same as today's `updateSandboxControlState` (`features/codegen/repository.ts:114-129`)                                                                                                                                                               |

Events:
`preview_status { status: 'paused', message: PRESENCE_PAUSED_MESSAGE, revisionId }`,
`preview_status { status: 'stopped', message: PRESENCE_STOPPED_MESSAGE, revisionId }`;
on control-server stop for a project also legacy
`sandbox_status { status: 'stopped', message: 'Preview sandbox stopped.', sandboxId, workerId: 'codegen-control' }`
built from `findLatestCodeGenerationForProject`.

Log stages: `codegen.presence.loop.start`, `codegen.presence.loop.tick_skipped`,
`codegen.presence.sweep.completed`
(`{ sessionsChecked, extended, paused, stopped, failed }`),
`codegen.presence.sweep.session_failed` (`{ sessionId, error }`),
`codegen.presence.session.paused`, `codegen.presence.session.stopped`
(`{ sessionId, reason: 'missing' | 'paused_too_long' | 'user_stop' }`),
`codegen.presence.heartbeat.touched` (debug),
`codegen.presence.heartbeat.resume_enqueued`
(`{ projectId, status: 'enqueued' | 'duplicate' }`),
`codegen.presence.heartbeat.enqueue_failed`, `codegen.sandbox.control.failed`
(existing).

HTTP responses (`application/json`, CORS headers from today's `getCorsHeaders`):

| Case                                          | Status                                         | Body                                                                                                                                                                                                                                                                                       |
| --------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| heartbeat, project row                        | 200                                            | `{ success: true, sandboxId: string \| null, timeoutMs: previewPresenceWindowMs, status: 'creating' \| 'ready' \| 'paused' \| 'resuming' \| 'none' }` (`'resuming'` when a resume was enqueued and there is no active session; `'none'` when there is no session and nothing was enqueued) |
| heartbeat, legacy row                         | as today (`sandbox-control-server.ts:153-197`) | as today                                                                                                                                                                                                                                                                                   |
| stop, project row                             | 200                                            | `{ success: true, stopped: true, sandboxId: string \| null }`                                                                                                                                                                                                                              |
| stop, legacy row                              | as today (`:209-240`)                          | as today                                                                                                                                                                                                                                                                                   |
| missing credentials / bad token / unknown row | 400 / 401 / 404                                | as today                                                                                                                                                                                                                                                                                   |

## Changes

Build order. (new) = new file.

1. `apps/code-generation-worker/src/features/preview-presence/presence-constants.ts`
   (new) — constants above.
2. `apps/code-generation-worker/src/features/preview-presence/keepalive-decision.ts`
   (new) + `keepalive-decision.test.ts` (new) — the decision table as a chain of
   early `return`s, one `if` per row, each with a one-line comment quoting the
   row.
3. `apps/code-generation-worker/src/features/preview-presence/presence-session-repository.ts`
   (new) + `presence-session-repository.integration.test.ts` (new, skips without
   Postgres) — interface + `PostgresPresenceSessionRepository` per the SQL
   table;
   `export const presenceSessionRepository = new PostgresPresenceSessionRepository()`.
4. `apps/code-generation-worker/src/features/preview-presence/__fixtures__/in-memory-presence-session-repository.ts`
   (new, written and frozen by `/feature-tdd`) — arrays of sessions/code
   generations/projects with the same conditional-update semantics; exposes
   `sessions` for assertions. Do not edit during execution.
5. `apps/code-generation-worker/src/features/preview-presence/preview-keepalive-sweeper.ts`
   (new) + `preview-keepalive-sweeper.test.ts` (new) — `runOneKeepAliveSweep`:
   - Step 1: `now = clock.now()`;
     `sessions = listSessionsWithSandbox(PRESENCE_SWEEP_BATCH_SIZE)`.
   - Step 2: `for (const session of sessions)` call
     `handleOneSession(session, now)` inside `try/catch`; a catch logs
     `session_failed` and increments `failed` (R7).
   - `handleOneSession` switches on the decided action:
     - both `extend_…` actions →
       `extendSandboxTimeout(sandboxId, previewSandboxIdleTimeoutMs)`; result
       `missing` → `stopSessionBecauseSandboxIsGone(session, now, 'missing')`;
       else `extended += 1`.
     - `wait_for_automatic_pause`, `leave_paused_session_alone` → nothing.
     - `check_whether_sandbox_paused` → `getSandboxState`: `paused` →
       `recordSessionAsPaused`; `running` → `pauseSandbox` then (`paused` →
       `recordSessionAsPaused`, `missing` → stop); `missing` → stop.
     - `kill_because_paused_too_long` → `killSandbox` (`killed` or `missing`),
       then `stopSessionBecauseSandboxIsGone(session, now, 'paused_too_long')`.
   - `recordSessionAsPaused` → `markPreviewSessionPaused({ pausedAt: now })`;
     only when it returns `true`: publish `preview_status paused`, log,
     `paused += 1`.
   - `stopSessionBecauseSandboxIsGone` →
     `markPreviewSessionStopped({ endedAt: now })`; only when `true`: publish
     `preview_status stopped`, log with reason, `stopped += 1`.
   - Step 3: log `sweep.completed` with the counters and return them.
6. `apps/code-generation-worker/src/features/preview-presence/preview-keepalive-loop.ts`
   (replaces stub) + `preview-keepalive-loop.test.ts` (new) —
   `PreviewKeepAliveLoop.start()` registers
   `setIntervalFunction(() => void this.runTickUnlessBusy(), intervalMs)`;
   `runTickUnlessBusy` keeps `currentSweep: Promise | null`, logs `tick_skipped`
   when busy, otherwise runs the sweep and clears `currentSweep` in `finally` (a
   rejected sweep is logged, never rethrown); `stop()` clears the interval and
   awaits `currentSweep`. Module-level `startPreviewKeepAliveLoop` builds the
   production sweeper (`presenceSessionRepository`, `createE2bSandboxGateway()`,
   `workerEventPublisher.publishProjectEventSafely`, `systemClock`,
   `serviceConfiguration`), creates the loop with
   `serviceConfiguration.previewKeepAliveIntervalMs`, logs `loop.start`, starts
   it and resolves; `stopPreviewKeepAliveLoop` awaits `loop?.stop()`.
7. `apps/code-generation-worker/src/features/code-generation/sandbox-control-server.ts`
   (rewritten) + `sandbox-control-server.test.ts` (new) — keep `getCorsHeaders`,
   `jsonResponse`, `readSandboxControlRequest` (`:23-77`) as they are, now
   taking `allowedOrigins` from dependencies. New
   `verifyControlledCodeGeneration(request, dependencies)` = today's
   `getControlledSandbox` (`:88-142`) using
   `presenceRepository.findCodeGenerationForControlToken` and
   `dependencies.verifyControlToken`. Then:
   - `handleSandboxHeartbeatRequest`: Step 1 verify (error → return it). Step 2
     `record.projectId === null` → `handleLegacySandboxHeartbeat` = today's
     `:153-197` using
     `legacySandboxClient.setTimeout(record.sandboxId, LEGACY_SANDBOX_HEARTBEAT_TIMEOUT_MS, { requestTimeoutMs: 30_000 })`
     and `updateLegacyCodeGenerationSandboxState`. Step 3
     `touchActivePreviewSessionHeartbeat({ projectId, now })`. Step 4 when the
     result is `null` or `status === 'paused'` →
     `enqueueHeartbeatResumeForProject(projectId)`: read
     `findProjectHeadRevision`; `headRevisionId === null` → skip; else
     `previewJobQueue.enqueueJob({ jobId: buildPreviewEnsureJobId(projectId, headRevisionId), deduplicateForSeconds: PREVIEW_ENSURE_DEDUPLICATE_SECONDS, payload: { kind: 'preview.ensure', projectId, userId: project.userId, revisionId: headRevisionId, triggeredByTurnId: null, reason: 'heartbeat_resume' } })`
     inside `try/catch` (catch → log `enqueue_failed`, R13). Step 5 answer 200
     per the table.
   - `handleSandboxStopRequest`: Step 1 verify. Step 2 legacy row → today's
     `:209-240` via `legacySandboxClient.kill`. Step 3 project row →
     `findActivePreviewSessionForProject`; when it has a `sandboxId` →
     `sandboxGateway.killSandbox` (`missing` ok); `markPreviewSessionStopped`;
     `updateLegacyCodeGenerationSandboxState({ codeGenerationId: record.id, status: 'stopped', errorMessage: null })`;
     publish `preview_status stopped` and the legacy `sandbox_status stopped`;
     answer 200.
   - `startSandboxControlServer()` builds production dependencies once
     (`presenceSessionRepository`, `createE2bSandboxGateway()`,
     `legacySandboxClient: Sandbox` from `e2b`, a
     `RedisStreamJobQueue<PreviewJobPayload>({ redisUrl: serviceConfiguration.redisUrl, streamKey: PREVIEW_JOBS_STREAM, defaultDeduplicateForSeconds: PREVIEW_ENSURE_DEDUPLICATE_SECONDS })`,
     `verifyCodeGenerationSandboxControlToken`, `workerEventPublisher` methods,
     `systemClock`, `serviceConfiguration.previewPresenceWindowMs`,
     `sandboxControlAllowedOrigins` and `sandboxControlPort` from
     `features/codegen/config.ts`) and serves the same routes, OPTIONS handling
     and 500 catch-all as today (`:243-285`).
8. `docs/learn/09-preview-presence.md` (new) — learning note.

## Edge cases

- **E1** User keeps the tab open and active → heartbeats every 30 s → every
  sweep extends; the sandbox never pauses (R3).
- **E2** User closes the laptop → no heartbeats → no extension → E2B pauses →
  sweep marks paused (R4).
- **E3** Heartbeat arrives for a paused session → resume enqueued once
  (deduplicated for 60 s even with several tabs) (R9).
- **E4** Heartbeat for a project whose first generation is still running (no
  HEAD, no session) → presence not recorded, nothing enqueued, 200 with
  `status: 'none'` and `sandboxId: null` (R9).
- **E5** Sandbox killed outside the app while the user is present → extend
  returns `missing` → session stopped; the next heartbeat finds no active
  session and enqueues an ensure (R3, R9).
- **E6** Session paused for 25 hours → killed, stopped; next visit recreates
  from HEAD (R5).
- **E7** Sandbox already gone when the 24 h kill runs → `missing` is success,
  session stopped (R5).
- **E8** E2B API times out for one session → logged, other sessions still
  handled (R7).
- **E9** A sweep takes longer than the interval → next tick skipped, no double
  E2B calls (R1).
- **E10** Two replicas sweep at the same time → conditional updates make the
  second "paused/stopped" write a no-op, so events are published once (R4, R5).
- **E11** Old code generation without project → exact legacy behaviour,
  including `404` + row `failed` when the sandbox is gone (R10).
- **E12** Redis down during heartbeat → presence still written, 200 returned,
  enqueue logged as failed (R13).
- **E13** Token for code generation A used with id B → 401 as today (R8).
- **E14** Mobile unmount stop for a project → sandbox killed, session stopped;
  the next open creates a fresh sandbox through an ensure (R11).

## Test plan

TDD order: pure decision → sweeper with fakes → loop timing → HTTP handlers →
Postgres.

- **TP01** (R2) A creating session is always extended ·
  `apps/code-generation-worker/src/features/preview-presence/keepalive-decision.test.ts`
- **TP02** (R3, E1) A ready session with a heartbeat 60 s ago and a 90 s window
  is "extend because user is present" ·
  `apps/code-generation-worker/src/features/preview-presence/keepalive-decision.test.ts`
- **TP03** (R4, R6) A ready session last seen 3 min ago waits; last seen 7 min
  ago is checked for pause; a ready session without any heartbeat uses `readyAt`
  ·
  `apps/code-generation-worker/src/features/preview-presence/keepalive-decision.test.ts`
- **TP04** (R5, R6) A session paused 25 h ago is killed; paused 1 h ago is left
  alone ·
  `apps/code-generation-worker/src/features/preview-presence/keepalive-decision.test.ts`
- **TP05** (R2, R3) The sweep extends creating and present sessions by the idle
  timeout on the in-memory gateway and reports the count ·
  `apps/code-generation-worker/src/features/preview-presence/preview-keepalive-sweeper.test.ts`
- **TP06** (R3, E5) Extending a sandbox the gateway reports missing marks the
  session stopped and publishes `preview_status stopped` ·
  `apps/code-generation-worker/src/features/preview-presence/preview-keepalive-sweeper.test.ts`
- **TP07** (R4, E2) An absent session past the threshold whose sandbox is paused
  becomes paused and publishes the paused message once ·
  `apps/code-generation-worker/src/features/preview-presence/preview-keepalive-sweeper.test.ts`
- **TP08** (R4) An absent session past the threshold whose sandbox still runs is
  paused through the gateway and recorded as paused ·
  `apps/code-generation-worker/src/features/preview-presence/preview-keepalive-sweeper.test.ts`
- **TP09** (R6) An absent session inside the threshold and a recently paused
  session cause no gateway calls (gateway records no extend/pause/kill) ·
  `apps/code-generation-worker/src/features/preview-presence/preview-keepalive-sweeper.test.ts`
- **TP10** (R5, E6, E7) A session paused for 25 h is killed and stopped, also
  when the gateway reports it missing ·
  `apps/code-generation-worker/src/features/preview-presence/preview-keepalive-sweeper.test.ts`
- **TP11** (R7, E8) A gateway that throws for the first session still lets the
  second session be extended, and the result counts one failure ·
  `apps/code-generation-worker/src/features/preview-presence/preview-keepalive-sweeper.test.ts`
- **TP12** (R4, E10) Marking an already paused session paused again publishes
  nothing the second time ·
  `apps/code-generation-worker/src/features/preview-presence/preview-keepalive-sweeper.test.ts`
- **TP13** (R1, E9) With a manual timer, a second tick while the first sweep is
  pending does not start another sweep ·
  `apps/code-generation-worker/src/features/preview-presence/preview-keepalive-loop.test.ts`
- **TP14** (R1) `stop()` clears the timer and resolves only after the running
  sweep finishes; a rejecting sweep does not crash the loop ·
  `apps/code-generation-worker/src/features/preview-presence/preview-keepalive-loop.test.ts`
- **TP15** (R8, E13) Missing credentials → 400, mismatched token → 401, unknown
  code generation → 404 ·
  `apps/code-generation-worker/src/features/code-generation/sandbox-control-server.test.ts`
- **TP16** (R9) A heartbeat for a project with a ready session updates its last
  heartbeat and answers 200 with status `ready` without enqueuing ·
  `apps/code-generation-worker/src/features/code-generation/sandbox-control-server.test.ts`
- **TP17** (R9, E3) Two heartbeats for a paused session enqueue exactly one
  `preview.ensure` with reason `heartbeat_resume` and the HEAD revision (second
  is a duplicate) ·
  `apps/code-generation-worker/src/features/code-generation/sandbox-control-server.test.ts`
- **TP18** (R9, E4) A heartbeat for a project without HEAD and without a session
  enqueues nothing and answers 200 ·
  `apps/code-generation-worker/src/features/code-generation/sandbox-control-server.test.ts`
- **TP19** (R10, E11) A heartbeat for a legacy row extends the legacy sandbox; a
  stopped legacy row answers `stopped: true`; a gone legacy sandbox answers 404
  and marks the row failed ·
  `apps/code-generation-worker/src/features/code-generation/sandbox-control-server.test.ts`
- **TP20** (R11, E14) A stop for a project kills the session sandbox, marks the
  session stopped, sets the legacy row to stopped and publishes both stopped
  events ·
  `apps/code-generation-worker/src/features/code-generation/sandbox-control-server.test.ts`
- **TP21** (R12) A stop for a legacy row kills it through the legacy client and
  marks the row stopped ·
  `apps/code-generation-worker/src/features/code-generation/sandbox-control-server.test.ts`
- **TP22** (R13, E12) A queue that throws on enqueue still yields a 200
  heartbeat with the session status ·
  `apps/code-generation-worker/src/features/code-generation/sandbox-control-server.test.ts`
- **TP23** (R4, R5, R9) The Postgres repository pauses only ready sessions,
  stops only active ones, and touches the heartbeat only of the active session
  (skips without Postgres) ·
  `apps/code-generation-worker/src/features/preview-presence/presence-session-repository.integration.test.ts`
- **TP24** (R9) A heartbeat for a code generation whose `project_id` points to a
  deleted project answers 200 with `status: 'none'` and enqueues nothing ·
  `apps/code-generation-worker/src/features/code-generation/sandbox-control-server.test.ts`
- **TP25** (R13, R9) A queue that throws on enqueue while there is no active
  session answers 200 with `status: 'none'`, never `'resuming'` ·
  `apps/code-generation-worker/src/features/code-generation/sandbox-control-server.test.ts`
- **TP26** (R11, E14) A stop with no active session answers 200 with
  `sandboxId: null` and marks the legacy row stopped; a repeated stop publishes
  `preview_status stopped` only once ·
  `apps/code-generation-worker/src/features/code-generation/sandbox-control-server.test.ts`
- **TP27** (R11) A gateway `killSandbox` that throws (not `missing`) makes the
  stop handler reject; the session stays active, the legacy row is unchanged and
  nothing is published ·
  `apps/code-generation-worker/src/features/code-generation/sandbox-control-server.test.ts`

## Out of scope

- Creating, resuming and applying revisions to sandboxes — spec 08.
- The backend heartbeat endpoint
  `POST /api/projects/:projectId/preview/heartbeat` — spec 12.
- Changing web/mobile to send heartbeats only while the tab is visible — spec 17
  (optional).
- Stale `creating` sessions that never get a sandbox — spec 16 (stale reaper).
- Per-session cost accounting (`cost_ms`) — later.

## Open questions

- **Q1** Should `stop` from mobile unmount really kill the project's sandbox,
  given other tabs may view the same project? — default: yes, keep today's
  mobile behaviour; the next heartbeat from any other tab enqueues an ensure
  that recreates it — blocks: R11.
- **Q2** Is 5 minutes of absence before pause right for a personal project? —
  default: yes (`PREVIEW_SANDBOX_IDLE_TIMEOUT_MS=300000`, change by env only) —
  blocks: nothing.
- **Q3** With more than `PRESENCE_SWEEP_BATCH_SIZE` active sessions, ordering by
  `updated_at ASC` puts just-touched (present) sessions last, so 500 long-
  paused rows can starve a watched preview of its extension. — default: keep the
  contract; revisit with ordering by status priority or paging — blocks: R3 at
  scale (edge-case finder #1).
- **Q4** `preview_status stopped` from the control-server stop needs a
  `revisionId`, but `findActivePreviewSessionForProject` returns only
  `{ id, sandboxId }`. — default: add `revisionId` to that result and publish
  it; tests do not assert `revisionId` on this event — blocks: R11.
- **Q5** A heartbeat that lands between the sweep's listing and its
  `markPreviewSessionPaused` still pauses a returning user's sandbox, because
  the update checks only `status = 'ready'`. — default: accept; the next
  heartbeat sees `paused` and enqueues a resume — blocks: nothing (edge-case
  finder #2).
- **Q6** A session made `ready` again after a pause has a fresh `ready_at` but
  an old `last_heartbeat_at`; `lastSeen = lastHeartbeatAt ?? readyAt` picks the
  old one and checks for pause at once. — default: keep the table as written;
  candidate fix is `max(lastHeartbeatAt, readyAt)` — blocks: R4 (edge-case
  finder #3).
- **Q7** A heartbeat for an archived project (`archived_at` set) with a paused
  or missing session enqueues `heartbeat_resume` and wakes it. — default: out of
  scope until archiving ships; would need `archivedAt` in
  `findProjectHeadRevision` — blocks: nothing (edge-case finder #8).

## Verification

```
bun test apps/code-generation-worker/src/features/preview-presence apps/code-generation-worker/src/features/code-generation/sandbox-control-server.test.ts
bunx turbo run check-types --filter=code-generation-worker
docker compose up -d postgres && bun test apps/code-generation-worker/src/features/preview-presence/presence-session-repository.integration.test.ts
bash .claude/scripts/repo-checks.sh .claude/worktrees/001-architecture-revamp-09 <base-sha>
```

Full verify from `.claude/CLAUDE.md` § Verify before merge (Bun services have no
lint script; say so). Manual check after wave 1: open a project, close the tab,
confirm in the E2B dashboard that the sandbox is paused after about 7 minutes
and resumes within seconds when the page is opened again.

## How to write the code (beginner-friendly rules for this spec)

Follow `../coding-style.md`. Write it so a first-year student can read the loop
like a story:

- Put all "what should we do with this session?" logic in the pure function
  `decideKeepAliveActionForSession` with one `if` per table row; the sweeper
  only executes the decided action. That split is the main teaching point of
  this spec.
- Action names are full sentences in snake case
  (`extend_because_user_is_present`), so a log line explains itself.
- Times are compared with helper functions named after the question they answer:
  `hasUserSentHeartbeatRecently`, `hasSessionBeenIdleLongerThanPauseThreshold`,
  `hasSessionBeenPausedTooLong`.
- No `Promise.all` in the sweep: one session at a time keeps logs readable and
  E2B traffic gentle.
- The control server keeps its small request-reading helpers; new logic goes
  into separate, clearly named functions instead of growing the existing ones.

## Learning note

Write `docs/learn/09-preview-presence.md`: what "presence" means, the timeline
diagram from Decisions, why the heartbeat only writes a timestamp (cheap
requests, E2B calls in one background loop), how E2B's "pause on timeout" saves
money while keeping the user's app warm, and how a returning user's heartbeat
wakes the preview up through a queued job.
