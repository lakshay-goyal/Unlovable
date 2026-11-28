# Spec 11 — Turns API: edit prompts and revert

Feature: 001-architecture-revamp · Task: T11 · Tier: deep · P: P4,P5,P6 ·
Depends: T00

## Problem

A generated app cannot be changed. The playground's "Ask for a change…" composer
only echoes the message on the client
(`apps/web/features/playground/components/code-playground.tsx:1164`), and
approving a plan again returns the existing generation
(`apps/backend/src/modules/plans/controllers/plans.controller.ts:397-436`).
There is no endpoint, queue job or history row for a follow-up change (P4, P5),
and nothing stops two changes from racing on the same app (P6). There is also no
way to go back to an earlier version.

When this task is done: `POST /api/projects/:projectId/turns` records a queued
**edit turn** based on the project's HEAD revision and puts a `codegen.edit` job
on the durable codegen stream (spec 07 does the LLM work); only one turn can be
active per project; and
`POST /api/projects/:projectId/revisions/:revisionId/revert` synchronously
creates a new revision that copies an older one, moves HEAD and asks the Preview
Manager to show it.

## Requirements

- **R1** (P4) When an owner sends `POST /api/projects/:projectId/turns` with a
  non-empty `message`, the project turns service shall insert a turn
  `{ kind: 'edit', status: 'queued', baseRevisionId: <project head>, userMessage: <trimmed message>, jobId: <new uuid> }`
  in the chosen thread, enqueue a `codegen.edit` job whose envelope `jobId`
  equals the turn's `jobId`, publish `turn_queued` on the project stream, and
  answer `202` with `{ turn, eventsUrl: '/api/projects/<projectId>/events' }`.
- **R2** (P4) If the project has no head revision yet, then the project turns
  service shall answer `409` with
  `The project has no code yet. Wait for the first generation to finish.` and
  insert nothing.
- **R3** (P5) When `threadId` is given, the project turns service shall use that
  thread only if it belongs to the project, and otherwise answer `404` with
  `Thread not found.`; when `threadId` is missing, it shall use the project's
  oldest thread.
- **R4** (P6) If another turn of the same project is `queued` or `running`
  (unique index `turn_one_active_per_project_idx`, Postgres error `23505`), then
  the project turns service shall answer `409` with
  `The project already has a change in progress. Wait for it to finish.`.
- **R5** (P6) Before inserting an edit turn, the project turns service shall
  call `assertUserCanStartAnotherGeneration(userId)` and let its
  `TooManyRequestsError` (429) pass through unchanged.
- **R6** (P6) If enqueueing the `codegen.edit` job fails, then the project turns
  service shall mark the turn `failed` with reason `internal_error` and message
  `Code generation queue is unavailable.`, and answer `503` with
  `Code generation queue is unavailable. Please try again.`.
- **R7** (P6) If publishing `turn_queued` fails, then the project turns service
  shall still answer `202` (the publisher logs and swallows the error).
- **R8** (P5) When an owner sends
  `POST /api/projects/:projectId/revisions/:revisionId/revert` for a revision of
  that project that is not HEAD, the project revert service shall insert a turn
  `{ kind: 'revert', status: 'running', baseRevisionId: <head>, userMessage: 'Revert to revision #<N>' }`,
  commit a new revision with `source: 'revert'`, `parentRevisionId: <head>` and
  the target revision's files, mark the turn `completed` with `resultRevisionId`
  and summary `Reverted to revision #<N>.`, publish `revision_committed` and
  `turn_completed`, enqueue `preview.ensure` for the new revision with reason
  `revision_committed` and `triggeredByTurnId: null`, and answer `202` with
  `{ turn, revision }`.
- **R9** (P5) If the revert target is the current HEAD, then the project revert
  service shall answer `409` with
  `This revision is already the current version.` and insert nothing.
- **R10** (P5) If the revert target revision does not belong to the project,
  then the project revert service shall answer `404` with `Revision not found.`.
- **R11** (P6) If the commit fails with `RevisionConflictError` (HEAD moved),
  then the project revert service shall mark the turn `failed` with reason
  `conflict` and answer `409` with
  `The project changed while reverting. Reload and try again.`; if it fails with
  `EmptyRevisionError` (the target's files equal HEAD's), it shall mark the turn
  `failed` with reason `no_changes` and answer the R9 `409`; any other error
  while loading the target files or committing shall mark the turn `failed` with
  reason `internal_error` and be rethrown (500).
- **R12** (P6) If enqueueing the preview job after a successful revert fails,
  then the project revert service shall log
  `backend.turns.revert.preview_enqueue_failed` and still answer `202` (the next
  heartbeat reconciles the preview, `decisions.md` D7).
- **R13** (P4) If the project does not exist, is archived or belongs to another
  user, then both routes shall answer `404` with `Project not found.`; without a
  session they shall answer `401`.

## Decisions

- The revert does not go through a worker: copying files and committing a
  revision needs no LLM — `decisions.md` D16.
- A revert turn is inserted directly as `running` (never `queued`), so it still
  occupies the one-active-turn slot while committing and blocks a concurrent
  edit — D17.
- Reverts never trigger automatic repair (`triggeredByTurnId: null`): the user
  is going back to a version they chose.
- Reverts do not consume the generation quota (no LLM cost); they are rate
  limited by `rateLimitRequests('revisions.revert')` already registered in spec
  00's routes.
- Turn status writes are conditional (`WHERE status IN (…)`) so a late write can
  never move a finished turn backwards — architecture doc § Missing practices.
- The `revisionStore`, `codegenJobQueue`, `previewJobQueue`,
  `backendEventPublisher` and the quota function are constructor dependencies
  with production defaults, so tests run without Redis, S3 or Postgres.
- The edit job's `techStack` is read from `project.tech_stack`, the job's
  `baseRevisionId` from the head read in the same request.

## Contracts

Routes, validators, DTOs (`TurnSummary`, `RevisionSummary`,
`CreateTurnResponseData`, `RevertRevisionResponseData`), job payloads
(`CodegenEditJobPayload`, `PreviewEnsureJobPayload`), events and queues are
fixed by spec 00 § B, § C, § I. New shapes introduced here:

```ts
// apps/backend/src/modules/projects/repositories/project-turns.repository.ts
export type ProjectForTurnRow = {
  id: string;
  userId: string;
  techStack: string;
  headRevisionId: string | null;
  name: string;
};
export type ThreadRow = { id: string; projectId: string };
export type TurnRow = {
  id: string;
  projectId: string;
  threadId: string;
  kind: TurnKind;
  status: TurnStatus;
  jobId: string;
  userMessage: string;
  assistantSummary: string | null;
  baseRevisionId: string | null;
  resultRevisionId: string | null;
  parentTurnId: string | null;
  repairAttempt: number;
  failureReason: TurnFailureReason | null;
  errorMessage: string | null;
  createdAt: Date;
  startedAt: Date | null;
  completedAt: Date | null;
};
export type RevisionInProjectRow = {
  id: string;
  projectId: string;
  number: number;
  parentRevisionId: string | null;
  turnId: string | null;
  source: RevisionSource;
  fileCount: number;
  bytes: number;
  sha256: string;
  buildStatus: RevisionBuildStatus;
  createdAt: Date;
};
export class ActiveTurnAlreadyExistsError extends Error {} // thrown by inserts on Postgres 23505
export interface ProjectTurnsRepository {
  findOwnedProjectForTurns(input: {
    userId: string;
    projectId: string;
  }): Promise<ProjectForTurnRow | null>; // archived → null
  findThreadInProject(input: {
    projectId: string;
    threadId: string;
  }): Promise<ThreadRow | null>;
  findDefaultThreadForProject(projectId: string): Promise<ThreadRow | null>; // oldest
  findRevisionInProject(input: {
    projectId: string;
    revisionId: string;
  }): Promise<RevisionInProjectRow | null>;
  insertQueuedEditTurn(input: {
    projectId: string;
    threadId: string;
    userId: string;
    baseRevisionId: string;
    userMessage: string;
    jobId: string;
  }): Promise<TurnRow>;
  insertRunningRevertTurn(input: {
    projectId: string;
    threadId: string;
    userId: string;
    baseRevisionId: string;
    userMessage: string;
    jobId: string;
  }): Promise<TurnRow>;
  markTurnAsCompleted(input: {
    turnId: string;
    resultRevisionId: string;
    assistantSummary: string;
  }): Promise<TurnRow | null>; // only from 'running'
  markTurnAsFailed(input: {
    turnId: string;
    reason: TurnFailureReason;
    message: string;
  }): Promise<TurnRow | null>; // only from 'queued'|'running'
}
export class PostgresProjectTurnsRepository implements ProjectTurnsRepository {
  constructor(database = db);
}
export const projectTurnsRepository: ProjectTurnsRepository;
```

```ts
// apps/backend/src/modules/projects/services/project-turns.service.ts
export type ProjectTurnsServiceDependencies = {
  projectTurnsRepository: ProjectTurnsRepository;
  codegenJobQueue: JobQueueProducer<CodegenJobPayload>;
  eventPublisher: {
    publishProjectEventSafely(event: ProjectStreamEvent): Promise<void>;
  };
  assertUserCanStartAnotherGeneration: (userId: string) => Promise<void>;
  createId: () => string; // randomUUID
  clock: Clock;
};
export class ProjectTurnsService {
  constructor(dependencies: ProjectTurnsServiceDependencies);
  createEditTurnForUser(input: {
    userId: string;
    projectId: string;
    message: string;
    threadId: string | null;
  }): Promise<CreateTurnResponseData>;
}
export const projectTurnsService: ProjectTurnsService;

// apps/backend/src/modules/projects/services/project-revert.service.ts
export class ProjectRevertService {
  constructor(dependencies: {
    projectTurnsRepository: ProjectTurnsRepository;
    revisionStore: RevisionStore;
    previewJobQueue: JobQueueProducer<PreviewJobPayload>;
    eventPublisher: {
      publishProjectEventSafely(event: ProjectStreamEvent): Promise<void>;
    };
    createId: () => string;
    clock: Clock;
  });
  revertProjectToRevisionForUser(input: {
    userId: string;
    projectId: string;
    revisionId: string;
  }): Promise<RevertRevisionResponseData>;
}
export const projectRevertService: ProjectRevertService;
```

Job enqueued by an edit turn (envelope `jobId` = `turn.jobId`, default
deduplication of `codegenJobQueue`):

```ts
{ kind: 'codegen.edit', projectId, threadId, turnId, userId, baseRevisionId: project.headRevisionId, userMessage, techStack: project.techStack }
```

Job enqueued after a revert
(`jobId = buildPreviewEnsureJobId(projectId, committed.revisionId)`,
`deduplicateForSeconds: PREVIEW_ENSURE_DEDUPLICATE_SECONDS`):

```ts
{ kind: 'preview.ensure', projectId, userId, revisionId: committed.revisionId, triggeredByTurnId: null, reason: 'revision_committed' }
```

Events published on `stream:events:project:{projectId}`: edit →
`turn_queued { kind: 'edit' }`; revert →
`revision_committed { turnId, revisionId, revisionNumber, source: 'revert', fileCount, changedPaths }`
then `turn_completed { turnId, revisionId, summary }`.

Log stages: `backend.turns.create.start|queued|conflict|enqueue_failed`,
`backend.turns.revert.start|committed|conflict|failed|preview_enqueue_failed`
with `{ userId, projectId, turnId, revisionId }` only (never the message text).

## Changes

1. `apps/backend/src/modules/projects/repositories/project-turns.repository.ts`
   (new) — `PostgresProjectTurnsRepository`. Every select names its columns.
   `findOwnedProjectForTurns`:
   `WHERE id = $projectId AND user_id = $userId AND archived_at IS NULL`.
   Inserts use `.insert(turn).values({...}).returning({...explicit columns})`; a
   small helper `isUniqueViolation(error)` checks `error.code === '23505'` (also
   on `error.cause`, since drizzle wraps pg errors) and rethrows
   `ActiveTurnAlreadyExistsError`. `markTurnAsCompleted`:
   `UPDATE turn SET status='completed', result_revision_id, assistant_summary, completed_at=now(), updated_at=now() WHERE id=$1 AND status='running' RETURNING …`.
   `markTurnAsFailed`:
   `… SET status='failed', failure_reason, error_message, completed_at, updated_at WHERE id=$1 AND status IN ('queued','running') RETURNING …`.
   `insertRunningRevertTurn` sets `kind 'revert'`, `status 'running'`,
   `started_at now()`. Also exports `mapTurnRowToSummary(row): TurnSummary` and
   `mapRevisionRowToSummary(row): RevisionSummary` (ISO dates).
2. `apps/backend/src/modules/projects/services/project-turns.service.ts` (new) —
   `createEditTurnForUser`, numbered steps:
   1. `findOwnedProjectForTurns` → null → `NotFoundError('Project not found.')`.
   2. `assertProjectHasHeadRevision(project)` →
      `ConflictError('The project has no code yet. Wait for the first generation to finish.')`.
   3. `chooseThreadForTurn(project, threadId)` → explicit thread via
      `findThreadInProject` (null → `NotFoundError('Thread not found.')`) else
      `findDefaultThreadForProject` (null →
      `NotFoundError('Thread not found.')`).
   4. `await assertUserCanStartAnotherGeneration(userId)`.
   5. `insertQueuedEditTurn` with `jobId = createId()`;
      `ActiveTurnAlreadyExistsError` →
      `ConflictError('The project already has a change in progress. Wait for it to finish.')`.
   6. `codegenJobQueue.enqueueJob({ jobId: turn.jobId, payload })`; on throw →
      `markTurnAsFailed({ reason: 'internal_error', message: 'Code generation queue is unavailable.' })`
      →
      `ServiceUnavailableError('Code generation queue is unavailable. Please try again.')`.
   7. `publishProjectEventSafely({ type: 'turn_queued', projectId, turnId, kind: 'edit', createdAt })`.
   8. Return
      `{ turn: mapTurnRowToSummary(turn), eventsUrl: \`/api/projects/${projectId}/events\`
      }`. Production instance wires `projectTurnsRepository`, `codegenJobQueue`(spec 00`shared/queues`), `backendEventPublisher`(spec 00`shared/events`), `assertUserCanStartAnotherGeneration`(spec 14 stub),`randomUUID`, `systemClock`.
3. `apps/backend/src/modules/projects/services/project-revert.service.ts` (new)
   — `revertProjectToRevisionForUser`, numbered steps:
   1. Owned project (404 `Project not found.`); head null →
      `ConflictError('The project has no code yet. Wait for the first generation to finish.')`.
   2. `findRevisionInProject` → null → `NotFoundError('Revision not found.')`.
   3. Target id equals head →
      `ConflictError('This revision is already the current version.')`.
   4. Default thread; `insertRunningRevertTurn({ userMessage: \`Revert to
      revision #${target.number}\`, jobId: createId()
      })`; `ActiveTurnAlreadyExistsError` → the R4 conflict.
   5. `files = await revisionStore.loadRevisionFiles({ projectId, revisionId: target.id })`.
   6. `committed = await revisionStore.commitRevision({ projectId, turnId: turn.id, parentRevisionId: head, source: 'revert', techStack: project.techStack, title: project.name, files })`;
      `RevisionConflictError` →
      `markTurnAsFailed('conflict', 'The project changed while reverting.')` →
      `ConflictError('The project changed while reverting. Reload and try again.')`;
      other errors → `markTurnAsFailed('internal_error', 'Revert failed.')` then
      rethrow.
   7. `markTurnAsCompleted({ resultRevisionId: committed.revisionId, assistantSummary: \`Reverted
      to revision #${target.number}.\` })`.
   8. Publish `revision_committed` then `turn_completed`.
   9. Enqueue `preview.ensure` (Contracts); catch → log
      `backend.turns.revert.preview_enqueue_failed`.
   10. Return `{ turn, revision }` where `revision` is built from `committed`
       (`number = committed.revisionNumber`, `parentRevisionId = head`,
       `turnId`, `source 'revert'`, `fileCount`, `bytes`, `sha256`,
       `buildStatus 'unknown'`, `createdAt = clock.now()`).
4. `apps/backend/src/modules/projects/controllers/project-turns.controller.ts` —
   replace both stubs: `requireSessionUserId`, read validated params/body, call
   one service method,
   `ResponseWriter.accepted(response, data, 'Change request queued.')` /
   `ResponseWriter.accepted(response, data, 'Revert committed.')`.
5. Tests (new): `services/project-turns.service.test.ts`,
   `services/project-revert.service.test.ts`,
   `repositories/__fixtures__/in-memory-project-turns-repository.ts` (enforces
   the one-active-turn rule by throwing `ActiveTurnAlreadyExistsError`,
   conditional status moves),
   `repositories/project-turns.repository.integration.test.ts` (skips without
   Postgres), `controllers/project-turns.controller.test.ts`.
6. `docs/learn/11-asking-for-changes-and-going-back.md` (new).

## Edge cases

- **E1** Message of only spaces → 400 from the spec 00 validator
  (`trim().min(1)`), service never called (R1).
- **E2** Two edit requests at the same moment → one 202, one 409 (unique index
  decides, no read-then-write race) (R4).
- **E3** Edit while the first create turn is still running → 409 no-code-yet if
  head is null, else the active-turn 409 (R2, R4).
- **E4** Redis down when enqueueing → turn ends `failed`, the slot is freed, 503
  (R6).
- **E5** Thread id of another project → 404 `Thread not found.` (R3).
- **E6** User over quota → 429 from spec 14 passes through, no turn inserted
  (R5).
- **E7** Revert to HEAD → 409, no turn row (R9).
- **E8** Revert while an edit is queued → 409 active-turn conflict (R8, R4).
- **E9** HEAD moves between reading the project and committing (a worker
  committed a repair) → turn failed `conflict`, 409 (R11).
- **E10** Revision store unavailable during revert → turn failed
  `internal_error`, 500 (R11).
- **E11** Preview queue down after a successful revert → still 202, HEAD already
  moved (R12).
- **E12** Another user's project or revision → 404 (R10, R13).
- **E13** Repeated revert to the same older revision (double click) → first
  succeeds; the second targets the old id, which is no longer HEAD, but its
  files equal HEAD's, so the store throws `EmptyRevisionError` → turn failed
  `no_changes`, 409 already-current, slot freed (R9, R11).
- **E14** Loading the target files fails after the turn is inserted → turn
  failed `internal_error`, rethrown, slot freed (R11).
- **E15** Queue down and the failed-status write also throws → still 503, the DB
  error is logged, not returned (R6).
- **E16** The turn is no longer `running` when the revert completes it
  (`markTurnAsCompleted` returns null) → HEAD already moved, so still publish,
  enqueue the preview and answer 202 with the revision (R8).
- **E17** Project with a head but no thread → revert answers 404
  `Thread not found.` and inserts nothing (R3, R8).
- **E18** Body without `threadId` reaches the controller as `undefined` → the
  controller passes `null`, the oldest thread is used (R3).

## Test plan

- **TP01** (R1) An owner's change request creates a queued edit turn on HEAD,
  enqueues a `codegen.edit` job with the turn's job id and techStack, publishes
  `turn_queued` and returns the events URL → turn summary, queued job payload,
  stream event ·
  `apps/backend/src/modules/projects/services/project-turns.service.test.ts`
- **TP02** (R2, E3) A project without a head revision answers the no-code-yet
  conflict and inserts nothing → `ConflictError` message, repository empty ·
  `apps/backend/src/modules/projects/services/project-turns.service.test.ts`
- **TP03** (R3, E5) An explicit thread of another project answers not found; no
  thread id uses the oldest thread → `NotFoundError('Thread not found.')` /
  turn.threadId ·
  `apps/backend/src/modules/projects/services/project-turns.service.test.ts`
- **TP04** (R4, E2) A second request while a turn is queued answers the
  in-progress conflict → `ConflictError` message, one turn stored ·
  `apps/backend/src/modules/projects/services/project-turns.service.test.ts`
- **TP05** (R5, E6) A quota function that throws `TooManyRequestsError` stops
  the request before any insert → same error, no turn ·
  `apps/backend/src/modules/projects/services/project-turns.service.test.ts`
- **TP06** (R6, E4) A failing queue marks the turn failed with `internal_error`
  and answers service unavailable → turn status/reason,
  `ServiceUnavailableError` ·
  `apps/backend/src/modules/projects/services/project-turns.service.test.ts`
- **TP07** (R7) A failing event stream does not fail the request → result
  returned, no throw ·
  `apps/backend/src/modules/projects/services/project-turns.service.test.ts`
- **TP08** (R8, E13) Reverting to revision #2 while HEAD is #4 commits revision
  #5 with source revert and #2's files, completes the turn, publishes two events
  and enqueues a preview ensure without a triggering turn → store head, turn
  summary, events, job payload ·
  `apps/backend/src/modules/projects/services/project-revert.service.test.ts`
- **TP09** (R9, E7) Reverting to HEAD answers the already-current conflict and
  inserts no turn → `ConflictError`, repository empty ·
  `apps/backend/src/modules/projects/services/project-revert.service.test.ts`
- **TP10** (R10, E12) A revision id from another project answers not found →
  `NotFoundError('Revision not found.')` ·
  `apps/backend/src/modules/projects/services/project-revert.service.test.ts`
- **TP11** (R11, E9) A commit that fails with `RevisionConflictError` marks the
  turn failed `conflict` and answers 409 → turn status/reason, `ConflictError`
  message ·
  `apps/backend/src/modules/projects/services/project-revert.service.test.ts`
- **TP12** (R11, E10) A commit that fails for another reason marks the turn
  failed `internal_error` and rethrows → turn status, same error ·
  `apps/backend/src/modules/projects/services/project-revert.service.test.ts`
- **TP13** (R12, E11) A failing preview queue after commit still returns the
  result → result returned, HEAD moved ·
  `apps/backend/src/modules/projects/services/project-revert.service.test.ts`
- **TP14** (R4, R8, E8) Revert while an edit turn is queued answers the
  in-progress conflict → `ConflictError` ·
  `apps/backend/src/modules/projects/services/project-revert.service.test.ts`
- **TP15** (R4, E2) The Postgres repository maps a duplicate active turn insert
  to `ActiveTurnAlreadyExistsError` and refuses to complete a turn that is not
  running (skips without Postgres) → error type, null return ·
  `apps/backend/src/modules/projects/repositories/project-turns.repository.integration.test.ts`
- **TP16** (R13, R1) The controllers answer 401 without a session, 404 for
  another user's project and 202 with the service data for the owner → status
  codes and bodies ·
  `apps/backend/src/modules/projects/controllers/project-turns.controller.test.ts`

- **TP17** (R9, R11, E13) Reverting to a revision whose files equal HEAD's
  (store throws `EmptyRevisionError`) answers the already-current conflict and
  marks the turn failed `no_changes` → `ConflictError` message, turn
  status/reason ·
  `apps/backend/src/modules/projects/services/project-revert.service.test.ts`
- **TP18** (R11, E14) A failing `loadRevisionFiles` marks the turn failed
  `internal_error` and rethrows → same error, turn status/reason ·
  `apps/backend/src/modules/projects/services/project-revert.service.test.ts`
- **TP19** (R6, E15) Queue and `markTurnAsFailed` both throwing still answers
  service unavailable → `ServiceUnavailableError` message ·
  `apps/backend/src/modules/projects/services/project-turns.service.test.ts`
- **TP20** (R8, E16) `markTurnAsCompleted` returning null after the commit still
  answers with the revision and enqueues the preview → result revision, preview
  job, `revision_committed` event ·
  `apps/backend/src/modules/projects/services/project-revert.service.test.ts`
- **TP21** (R3, R8, E17) A project with no thread answers Thread not found on
  revert and inserts no turn → `NotFoundError('Thread not found.')`, repository
  empty ·
  `apps/backend/src/modules/projects/services/project-revert.service.test.ts`
- **TP22** (R3, E18) A turn body without `threadId` through the real route lands
  on the default thread → 202 body `turn.threadId` ·
  `apps/backend/src/modules/projects/controllers/project-turns.controller.test.ts`

## Out of scope

- Doing the edit (context, LLM, SEARCH/REPLACE, commit) — spec 07.
- The project event stream endpoint — spec 10.
- Rate-limit and quota rules — spec 14 (this spec only calls the seam).
- Cancelling a running turn — later feature (`cancelled` status is reserved).
- Creating extra threads — later; every project has one default thread today.

## Open questions

- **Q1** Should a failed edit turn be retryable with one click (re-enqueue the
  same message)? — default: no, the user sends the message again (a new turn) —
  blocks: nothing.
- **Q2** Should revert count against the generation quota? — default: no, no LLM
  cost — blocks: nothing.

- **Q3** `turn_queued` is published after the job is enqueued, so a fast worker
  can publish `turn_started` first — default: keep the order; clients never move
  a turn's status backwards (spec 17) — blocks: nothing.
- **Q4** HEAD can move between the project read and the edit insert (the quota
  call awaits in between), queuing a turn on a stale base — default: accept;
  spec 07 fails it with `conflict` — blocks: nothing.
- **Q5** `enqueueJob` can throw after the XADD landed (client timeout), leaving
  a failed turn with a live job — default: rely on spec 07's conditional
  `queued → running` claim dropping the job — blocks: nothing.
- **Q6** Should a failed revert publish `turn_failed`? — default: no, the turn
  list shows it — blocks: nothing.

## Verification

```
bun test apps/backend/src/modules/projects
bunx turbo run check-types --filter=backend
docker compose up -d postgres && bun test apps/backend/src/modules/projects/repositories
bunx turbo run lint --filter='!mobile' && bun run format:check && bunx turbo run check-types --filter='!mobile' && bun test && bunx turbo run build --filter='!mobile'
bash .claude/scripts/repo-checks.sh .claude/worktrees/001-architecture-revamp-11 <base-sha>
```

## How to write the code (beginner-friendly rules for this spec)

Follow `../coding-style.md` — write it so a first-year student could read it as
their first project. For this spec:

- Each numbered step in Changes is one short private method with the step number
  in a comment
  (`// Step 5: insert the queued edit turn; the database refuses a second active turn`).
- Guard functions with plain names throw named errors:
  `assertProjectHasHeadRevision`, `chooseThreadForTurn`,
  `assertRevisionIsNotAlreadyHead`.
- Translate database errors once, in the repository
  (`ActiveTurnAlreadyExistsError`), so the service never looks at Postgres error
  codes.
- No clever helpers: build each job payload and event as a literal object you
  can read top to bottom.

## Learning note

Write `docs/learn/11-asking-for-changes-and-going-back.md`: what a turn is, the
life of an edit turn (`queued → running → completed/failed`) as an ASCII
diagram, why the database (not the code) guarantees one active change per
project, and why a revert is "a new revision that copies an old one" instead of
deleting history.
