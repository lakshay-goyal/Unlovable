# Spec 12 — Preview API: ensure, heartbeat, status, stop

Feature: 001-architecture-revamp · Task: T12 · Tier: standard · P: P2,P3,P6 ·
Depends: T00

## Problem

Today the only way for a client to ask for a preview is
`POST /api/code-generations/:id/restore-preview`
(`apps/backend/src/modules/plans/routes/plans.routes.ts:56-60` →
`plans.controller.ts:594-646`), which pushes a new restore job on every call and
therefore creates a new sandbox every time
(`apps/code-generation-worker/src/features/code-generation/jobs.ts:114-137`).
Presence is reported to a different service (the codeGeneration control server,
`sandbox-control-server.ts:144-198`) with a 24-hour bearer token minted in
`apps/backend/src/modules/plans/services/code-generation-response.service.ts:34-39`,
and that heartbeat does an E2B call on every request. Nothing reconciles a
preview that shows an old revision with the project's HEAD. Spec 00 registered
the new project preview routes
(`apps/backend/src/modules/projects/routes/projects.routes.ts`, spec 00 § I) but
their controllers answer `501`.

When this task is done, four session-authenticated endpoints manage a project's
preview: read its status, ensure it (idempotent, deduplicated), send a cheap
presence heartbeat that also resumes a paused preview or reconciles it with
HEAD, and stop it. All sandbox work is delegated to the Preview Manager through
`stream:jobs:preview` (spec 08); the backend only reads and writes
`preview_session` rows and enqueues jobs.

## Requirements

- **R1** (P6) When any of the four preview endpoints is called without a session
  user, the backend shall answer `401`; when the project does not exist or
  belongs to another user, it shall answer `404` with `Project not found.`.
- **R2** (P2) When `GET /api/projects/:projectId/preview` is called, the preview
  service shall return the project's active session (status `creating`, `ready`
  or `paused`) as a `PreviewSessionSummary`, or `null` when there is none.
- **R3** (P2) If `POST /api/projects/:projectId/preview` is called for a project
  without a HEAD revision, then the preview service shall throw
  `ConflictError('The project has no code yet. Wait for the first generation to finish.')`
  (409).
- **R4** (P6) When the project's active session is `ready` at the HEAD revision,
  the ensure endpoint shall answer `200` with `{ preview, queued: false }` and
  enqueue nothing.
- **R5** (P2) Otherwise the ensure endpoint shall enqueue `preview.ensure` with
  `revisionId = headRevisionId`, `reason 'user_opened_project'`,
  `triggeredByTurnId null`, job id
  `buildPreviewEnsureJobId(projectId, headRevisionId)` and
  `deduplicateForSeconds = PREVIEW_ENSURE_DEDUPLICATE_SECONDS`, and answer `202`
  with `{ preview: <active session or null>, queued: true }`, also when the
  queue reports a duplicate.
- **R6** (P6) If enqueuing the ensure or stop job throws, then the preview
  service shall throw
  `ServiceUnavailableError('Preview queue is unavailable. Please try again.')`
  (503).
- **R7** (P3) When `POST /api/projects/:projectId/preview/heartbeat` is called,
  the preview service shall set `last_heartbeat_at = clock.now()` on the
  project's active session (if any) with one conditional `UPDATE … RETURNING`.
- **R8** (P3) After recording presence, the preview service shall decide the
  follow-up: no HEAD → `none`; no active session → enqueue ensure, action
  `ensure_queued`; session `paused` → enqueue ensure, action `resume_queued`;
  session `ready` at a revision other than HEAD → enqueue ensure, action
  `ensure_queued`; otherwise `none`. Every follow-up enqueue uses reason
  `heartbeat_resume`, the HEAD revision, the same job id and deduplication as
  R5, so a heartbeat enqueues at most one job.
- **R9** (P6) If the heartbeat's follow-up enqueue throws, then the preview
  service shall log `backend.preview.heartbeat.enqueue_failed` and still answer
  `200` with action `none`.
- **R10** (P3) The heartbeat response shall contain the (updated) session
  summary, the action, and `nextHeartbeatInMs = env.previewHeartbeatIntervalMs`.
- **R11** (P2) When `POST /api/projects/:projectId/preview/stop` is called, the
  preview service shall enqueue `preview.stop` with reason `user_requested` (job
  id `preview-stop:<projectId>:<epoch seconds>`) and answer `202` with
  `{ queued: true }`.
- **R12** (P6) The preview controllers shall only read the request, call one
  service method, and answer through `ResponseWriter` with the status and
  message in the Contracts table.

## Decisions

- Heartbeat writes a timestamp only; the keep-alive loop (spec 09) does the E2B
  calls — decisions.md D9.
- The heartbeat doubles as the reconcile step that replaces an outbox: a preview
  behind HEAD is re-ensured on the next beat — decisions.md D7.
- Ensure and heartbeat follow-ups share one job id per `(project, HEAD)`, so the
  page-open ensure, the heartbeat resume and the worker's `revision_committed`
  ensure (specs 06/07) collapse into a single job inside the 60-second window —
  spec 00 § C.
- A failing follow-up enqueue does not fail the heartbeat: presence was recorded
  and the next beat (30 s later) retries.
- Ownership check uses spec 00's `requireProjectOwnedByUser`, injected so
  service tests need no Postgres.
- Backend validators and route registration already exist (spec 00 § I); this
  spec does not touch them.

## Contracts

Shared shapes: `PreviewSessionSummary`, `EnsurePreviewResponseData`,
`PreviewHeartbeatResponseData`, `PreviewHeartbeatAction`, `PreviewJobPayload`
(spec 00 § B), `previewJobQueue` (§ I), `requireSessionUserId`,
`requireProjectOwnedByUser` (§ I), `buildPreviewEnsureJobId`,
`PREVIEW_ENSURE_DEDUPLICATE_SECONDS` (§ C). This spec introduces:

```ts
// apps/backend/src/modules/projects/repositories/project-preview.repository.ts
export type PreviewSessionRow = {
  id: string;
  projectId: string;
  revisionId: string | null;
  status: PreviewSessionStatus;
  previewUrl: string | null;
  lastHeartbeatAt: Date | null;
  readyAt: Date | null;
  pausedAt: Date | null;
  errorMessage: string | null;
};
export interface ProjectPreviewRepository {
  findActivePreviewSession(
    projectId: string
  ): Promise<PreviewSessionRow | null>;
  recordPreviewHeartbeat(input: {
    projectId: string;
    now: Date;
  }): Promise<PreviewSessionRow | null>;
}
export class PostgresProjectPreviewRepository implements ProjectPreviewRepository {
  constructor(database = db);
}
export const projectPreviewRepository: ProjectPreviewRepository;

// apps/backend/src/modules/projects/services/project-preview.service.ts
// StopPreviewResponseData comes from @repo/shared-types (spec 00 § B).
export type EnsurePreviewResult = {
  httpStatus: 200 | 202;
  data: EnsurePreviewResponseData;
};
export type HeartbeatFollowUp = {
  action: PreviewHeartbeatAction;
  shouldEnqueueEnsure: boolean;
};
export function decideHeartbeatFollowUp(input: {
  activeSession: PreviewSessionRow | null;
  headRevisionId: string | null;
}): HeartbeatFollowUp;
export function toPreviewSessionSummary(
  row: PreviewSessionRow
): PreviewSessionSummary;
export class ProjectPreviewService {
  constructor(dependencies: {
    repository: ProjectPreviewRepository;
    previewJobQueue: JobQueueProducer<PreviewJobPayload>;
    findOwnedProject: (input: {
      userId: string;
      projectId: string;
    }) => Promise<{
      id: string;
      userId: string;
      headRevisionId: string | null;
    }>;
    clock: Clock;
    configuration: { heartbeatIntervalMs: number };
  });
  getProjectPreview(input: {
    userId: string;
    projectId: string;
  }): Promise<{ preview: PreviewSessionSummary | null }>;
  ensureProjectPreview(input: {
    userId: string;
    projectId: string;
  }): Promise<EnsurePreviewResult>;
  recordProjectPreviewHeartbeat(input: {
    userId: string;
    projectId: string;
  }): Promise<PreviewHeartbeatResponseData>;
  stopProjectPreview(input: {
    userId: string;
    projectId: string;
  }): Promise<StopPreviewResponseData>;
}
export const projectPreviewService: ProjectPreviewService; // repository, previewJobQueue, requireProjectOwnedByUser, systemClock, { heartbeatIntervalMs: env.previewHeartbeatIntervalMs }

// apps/backend/src/modules/projects/controllers/project-preview.controller.ts (replaces the spec 00 stubs; same export names)
export function createProjectPreviewControllers(
  service: ProjectPreviewService,
  readUserId = requireSessionUserId
): {
  getProjectPreviewController: RequestHandler;
  ensureProjectPreviewController: RequestHandler;
  sendProjectPreviewHeartbeatController: RequestHandler;
  stopProjectPreviewController: RequestHandler;
};
export const {
  getProjectPreviewController,
  ensureProjectPreviewController,
  sendProjectPreviewHeartbeatController,
  stopProjectPreviewController,
} = createProjectPreviewControllers(projectPreviewService);
```

Repository SQL (explicit columns:
`id, project_id, revision_id, status, preview_url, last_heartbeat_at, ready_at, paused_at, error_message`):

| Method                     | SQL shape                                                                                                                                                  |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `findActivePreviewSession` | `SELECT <columns> FROM preview_session WHERE project_id = $1 AND status IN ('creating','ready','paused') LIMIT 1`                                          |
| `recordPreviewHeartbeat`   | `UPDATE preview_session SET last_heartbeat_at = $2, updated_at = $2 WHERE project_id = $1 AND status IN ('creating','ready','paused') RETURNING <columns>` |

Heartbeat follow-up table (`decideHeartbeatFollowUp`):

| HEAD   | active session                 | action          | enqueue |
| ------ | ------------------------------ | --------------- | ------- |
| `null` | any                            | `none`          | no      |
| set    | none                           | `ensure_queued` | yes     |
| set    | `paused`                       | `resume_queued` | yes     |
| set    | `ready`, `revisionId ≠ HEAD`   | `ensure_queued` | yes     |
| set    | `ready` at HEAD, or `creating` | `none`          | no      |

HTTP responses (body is the `ResponseWriter` envelope
`{ success, data, message }`):

| Endpoint                                                       | Status                | `data`                                        | `message`                    |
| -------------------------------------------------------------- | --------------------- | --------------------------------------------- | ---------------------------- |
| `GET /api/projects/:projectId/preview`                         | 200                   | `{ preview: PreviewSessionSummary \| null }`  | `Preview loaded.`            |
| `POST /api/projects/:projectId/preview` (ready at HEAD)        | 200                   | `EnsurePreviewResponseData` (`queued: false`) | `Preview is ready.`          |
| `POST /api/projects/:projectId/preview` (enqueued / duplicate) | 202                   | `EnsurePreviewResponseData` (`queued: true`)  | `Preview is being prepared.` |
| `POST /api/projects/:projectId/preview/heartbeat`              | 200                   | `PreviewHeartbeatResponseData`                | `Heartbeat recorded.`        |
| `POST /api/projects/:projectId/preview/stop`                   | 202                   | `StopPreviewResponseData`                     | `Preview stop requested.`    |
| errors                                                         | 401 / 404 / 409 / 503 | —                                             | messages from R1, R3, R6     |

Log stages (via `logGenerationPipelineEvent`, ids only):
`backend.preview.ensure.already_ready`, `backend.preview.ensure.enqueued`
(`{ projectId, revisionId, status: 'enqueued' | 'duplicate' }`),
`backend.preview.ensure.enqueue_failed`,
`backend.preview.heartbeat.follow_up_enqueued`
(`{ projectId, action, status }`), `backend.preview.heartbeat.enqueue_failed`,
`backend.preview.stop.enqueued`.

## Changes

Build order. (new) = new file.

1. `apps/backend/src/modules/projects/repositories/project-preview.repository.ts`
   (new) + `project-preview.repository.integration.test.ts` (new, skips without
   Postgres) — interface, `PostgresProjectPreviewRepository` using drizzle
   (`db.select({...}).from(previewSession).where(and(eq(previewSession.projectId, projectId), inArray(previewSession.status, ['creating','ready','paused']))).limit(1)`
   and
   `db.update(previewSession).set({ lastHeartbeatAt: now, updatedAt: now }).where(...).returning({...})`),
   modelled on the repository style of
   `apps/plan-generation-worker/src/features/plans/worker/repository.ts`.
2. `apps/backend/src/modules/projects/services/project-preview.service.ts`
   (new) + `project-preview.service.test.ts` (new) — the class, the two exported
   pure helpers, and the production instance. Methods, each with numbered step
   comments:
   - `getProjectPreview`: Step 1 `findOwnedProject` (throws `NotFoundError` →
     404). Step 2 `findActivePreviewSession`. Step 3 map with
     `toPreviewSessionSummary` (dates → `toISOString()`, `null` stays `null`) or
     `null`.
   - `ensureProjectPreview`: Step 1 owned project. Step 2
     `assertProjectHasHeadRevision(project)` → `ConflictError` (R3). Step 3
     active session; `isSessionReadyAtRevision(session, head)` → log
     `already_ready`, return
     `{ httpStatus: 200, data: { preview, queued: false } }`. Step 4
     `enqueueEnsureJobForHead({ project, userId, reason: 'user_opened_project' })`
     inside `try/catch` → catch logs `enqueue_failed` and throws
     `ServiceUnavailableError` (R6). Step 5 return
     `{ httpStatus: 202, data: { preview: session summary or null, queued: true } }`.
   - `recordProjectPreviewHeartbeat`: Step 1 owned project. Step 2
     `recordPreviewHeartbeat({ projectId, now: clock.now() })`. Step 3
     `followUp = decideHeartbeatFollowUp({ activeSession: updatedRow, headRevisionId })`.
     Step 4 when `shouldEnqueueEnsure`:
     `enqueueEnsureJobForHead({ reason: 'heartbeat_resume' })` in `try/catch`;
     catch → log `enqueue_failed`, `action = 'none'` (R9). Step 5 return
     `{ preview, action, nextHeartbeatInMs: configuration.heartbeatIntervalMs }`.
   - `stopProjectPreview`: Step 1 owned project. Step 2
     `previewJobQueue.enqueueJob({ jobId: \`preview-stop:${projectId}:${Math.floor(now
     / 1000)}\`, payload: { kind: 'preview.stop', projectId, userId, reason:
     'user_requested' }
     })`in`try/catch`→`ServiceUnavailableError`. Step 3 log `stop.enqueued`, return `{
     queued: true }`.
   - `private enqueueEnsureJobForHead({ project, userId, reason })` →
     `previewJobQueue.enqueueJob({ jobId: buildPreviewEnsureJobId(project.id, head), deduplicateForSeconds: PREVIEW_ENSURE_DEDUPLICATE_SECONDS, payload: { kind: 'preview.ensure', projectId, userId, revisionId: head, triggeredByTurnId: null, reason } })`,
     logs the result status, returns it.
3. `apps/backend/src/modules/projects/controllers/project-preview.controller.ts`
   (replaces stubs) + `project-preview.controller.test.ts` (new) — each
   controller: `const userId = await readUserId(request)`;
   `const { projectId } = request.params as unknown as ProjectIdParams` (type
   from `validators/projects.schema.ts`); call the service; answer with
   `ResponseWriter.success` / `ResponseWriter.accepted` per the table (ensure
   uses `result.httpStatus` to pick). No business logic.
4. `docs/learn/12-backend-preview-api.md` (new) — learning note.

## Edge cases

- **E1** Another user's project id → 404 `Project not found.` and no job (R1).
- **E2** No session cookie → 401 before any query (R1).
- **E3** Project whose first generation has not finished (no HEAD) → ensure 409;
  heartbeat 200 with action `none` (R3, R8).
- **E4** User opens the page in three tabs at once → three ensures, one job
  (`duplicate` for the others), all answered 202 `queued: true` (R5).
- **E5** Preview already ready at HEAD → 200 `queued: false`, nothing enqueued
  (R4).
- **E6** Preview paused because the user went away → the first heartbeat after
  return answers `resume_queued` and enqueues one resume job (R8).
- **E7** A new revision was committed but the worker's preview job was lost →
  the heartbeat sees `ready` at an older revision and answers `ensure_queued`
  (R8).
- **E8** Session `creating` (sandbox being built) → heartbeat records presence,
  action `none` (R8).
- **E9** Redis down: ensure / stop → 503; heartbeat → 200 action `none` with the
  failure logged (R6, R9).
- **E10** Heartbeat when there is no active session row at all → nothing
  updated, `preview: null`, ensure enqueued when HEAD exists (R7, R8).

## Test plan

TDD order: pure helpers → service with fakes → controllers → Postgres.

- **TP01** (R8) The follow-up table: no HEAD → none; no session → ensure_queued;
  paused → resume_queued; ready at old revision → ensure_queued; ready at HEAD
  or creating → none ·
  `apps/backend/src/modules/projects/services/project-preview.service.test.ts`
- **TP02** (R2) A session row with dates maps to a summary with ISO strings and
  `null`s preserved ·
  `apps/backend/src/modules/projects/services/project-preview.service.test.ts`
- **TP03** (R1, E1) Every service method rejects another user's project with
  `NotFoundError` and enqueues nothing ·
  `apps/backend/src/modules/projects/services/project-preview.service.test.ts`
- **TP04** (R2) Get returns the active session summary, or `null` when only a
  stopped session exists ·
  `apps/backend/src/modules/projects/services/project-preview.service.test.ts`
- **TP05** (R3, E3) Ensure on a project without HEAD throws `ConflictError` with
  the documented message ·
  `apps/backend/src/modules/projects/services/project-preview.service.test.ts`
- **TP06** (R4, E5) Ensure when the session is ready at HEAD returns status 200,
  `queued: false` and enqueues nothing ·
  `apps/backend/src/modules/projects/services/project-preview.service.test.ts`
- **TP07** (R5, E4) Ensure without a ready session enqueues one job with the
  HEAD revision, reason `user_opened_project` and the documented job id; a
  second call is a duplicate and still returns 202 `queued: true` ·
  `apps/backend/src/modules/projects/services/project-preview.service.test.ts`
- **TP08** (R6, E9) A queue that throws makes ensure and stop throw
  `ServiceUnavailableError` ·
  `apps/backend/src/modules/projects/services/project-preview.service.test.ts`
- **TP09** (R7, R10) A heartbeat stores the fake clock's time as
  `lastHeartbeatAt` and returns it with `nextHeartbeatInMs` from configuration ·
  `apps/backend/src/modules/projects/services/project-preview.service.test.ts`
- **TP10** (R8, E6) A heartbeat for a paused session enqueues one ensure with
  reason `heartbeat_resume` and answers `resume_queued`; two heartbeats enqueue
  one job ·
  `apps/backend/src/modules/projects/services/project-preview.service.test.ts`
- **TP11** (R8, E7, E10) A heartbeat for a session ready at an old revision, and
  one with no session at all, both enqueue an ensure for HEAD and answer
  `ensure_queued` ·
  `apps/backend/src/modules/projects/services/project-preview.service.test.ts`
- **TP12** (R8, E8) A heartbeat for a creating session records presence and
  enqueues nothing ·
  `apps/backend/src/modules/projects/services/project-preview.service.test.ts`
- **TP13** (R9, E9) A heartbeat whose follow-up enqueue throws still resolves
  with action `none` ·
  `apps/backend/src/modules/projects/services/project-preview.service.test.ts`
- **TP14** (R11) Stop enqueues one `preview.stop` with reason `user_requested`
  and returns `{ queued: true }` ·
  `apps/backend/src/modules/projects/services/project-preview.service.test.ts`
- **TP15** (R12, R1, E2) Through an Express app with the routes' validators, the
  controllers answer 200 / 202 with the documented messages, and 401 when the
  injected session reader finds no user ·
  `apps/backend/src/modules/projects/controllers/project-preview.controller.test.ts`
- **TP16** (R7) The Postgres repository updates the heartbeat only on an active
  session and returns `null` when only stopped sessions exist (skips without
  Postgres) ·
  `apps/backend/src/modules/projects/repositories/project-preview.repository.integration.test.ts`

- **TP17** (R4, R5) Ensure for a session `ready` at an older revision, or
  `creating` / `paused`, answers 202 `queued: true` with the existing session
  summary (not `null`) and enqueues one job for HEAD ·
  `apps/backend/src/modules/projects/services/project-preview.service.test.ts`
- **TP18** (R9, R7, R10) A heartbeat whose follow-up enqueue throws still
  returns the recorded session (`lastHeartbeatAt` = clock time), action `none`
  and the configured interval ·
  `apps/backend/src/modules/projects/services/project-preview.service.test.ts`
- **TP19** (R11) The stop job id uses the injected clock in epoch seconds
  (`preview-stop:<projectId>:1700000000` at `1_700_000_000_500` ms) ·
  `apps/backend/src/modules/projects/services/project-preview.service.test.ts`
- **TP20** (R12, R3, R6, R9) Through Express with the real `errorHandler`:
  ensure without HEAD → 409 envelope, ensure and stop with a failing queue → 503
  envelope with the R6 message, heartbeat with a failing queue → 200 action
  `none` ·
  `apps/backend/src/modules/projects/controllers/project-preview.controller.test.ts`

## Out of scope

- Creating/resuming sandboxes and applying files — spec 08.
- Keep-alive, pause and kill of idle sandboxes — spec 09.
- The legacy restore endpoint mapping onto `preview.ensure` — spec 13.
- Rate limits on these routes (already wired as
  `rateLimitRequests('preview.ensure' | 'preview.heartbeat')` by spec 00,
  implemented by spec 14).
- Web client calls to these endpoints — spec 17.

## Open questions

- **Q1** (resolved) `StopPreviewResponseData = { queued: boolean }` is now in
  `@repo/shared-types` (spec 00 § B) — blocks: nothing.
- **Q2** Should ensure also answer `queued: false` when a session is `creating`
  (already being built)? — default: no, enqueue anyway; the job id deduplicates
  and the Preview Manager's lock serialises the work — blocks: nothing.

- **Q3** (edge-case-finder) A heartbeat after a user stop finds no active
  session and re-ensures, so the preview comes back within one beat (R8 vs R11).
  Skip re-ensure when the latest session ended `stopped` by `user_requested`? —
  default: no change in this spec; tests follow R8 as written — blocks: nothing.
- **Q4** (edge-case-finder) Ensure within 60 s of a previous ensure for the same
  HEAD is a silent `duplicate` (stop then reopen, or retry after `failed`).
  Clear the dedup key on stop/failure, or expose `duplicate`? — default: keep
  `queued: true` per R5 — blocks: nothing.
- **Q5** (edge-case-finder) `failed` sessions are invisible to GET and every
  heartbeat re-ensures about once a minute. Retry cap, backoff, or surface the
  last failed session? — default: none in this spec — blocks: nothing.
- **Q6** (edge-case-finder) `requireProjectOwnedByUser` ignores
  `project.archivedAt`, so ensure/heartbeat on an archived project keeps
  creating sandboxes. 404/409 for archived? — default: no change here — blocks:
  nothing.
- **Q7** (edge-case-finder) HEAD read in step 1 can be stale by the enqueue in
  step 4, enqueuing an older revision after the worker's newer ensure. Does the
  Preview Manager (spec 08) re-check HEAD? — default: rely on the next heartbeat
  reconcile — blocks: nothing.

## Verification

```
bun test apps/backend/src/modules/projects/services/project-preview.service.test.ts apps/backend/src/modules/projects/controllers/project-preview.controller.test.ts
bunx turbo run check-types --filter=backend
docker compose up -d postgres && bun test apps/backend/src/modules/projects/repositories/project-preview.repository.integration.test.ts
bash .claude/scripts/repo-checks.sh .claude/worktrees/001-architecture-revamp-12 <base-sha>
```

Full verify from `.claude/CLAUDE.md` § Verify before merge. Manual check after
wave 1:
`curl -b <cookie> -X POST localhost:3002/api/projects/<id>/preview/heartbeat`
returns `Heartbeat recorded.` and the row's `last_heartbeat_at` moves.

## How to write the code (beginner-friendly rules for this spec)

Follow `../coding-style.md`. Keep it readable for a first-year student:

- Controllers are five lines each: read user id, read params, call one service
  method, write the response. Nothing else.
- Put the heartbeat rules in the pure function `decideHeartbeatFollowUp` with
  one `if` per table row and a comment quoting that row; the service only acts
  on its answer.
- Guard names say the rule: `assertProjectHasHeadRevision`,
  `isSessionReadyAtRevision`.
- One `try/catch` per enqueue, with a comment explaining why the heartbeat
  swallows the error and why ensure does not.
- No new libraries; dates become strings in one mapper function
  (`toPreviewSessionSummary`).

## Learning note

Write `docs/learn/12-backend-preview-api.md`: the four endpoints and what each
returns, why a heartbeat is just "I am still here" written to the database, how
one job id (`preview-ensure:<project>:<revision>`) makes three tabs and two
services ask for the same preview without creating three sandboxes, and how the
heartbeat quietly fixes a preview that fell behind the latest revision.
