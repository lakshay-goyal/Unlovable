# Spec 13 — Legacy plans module bridge

Feature: 001-architecture-revamp · Task: T13 · Tier: deep · P: P2,P3,P5,P6,P7 ·
Depends: T00

## Problem

The existing plan and code-generation endpoints are what web and mobile use
today, and they carry most of the gaps found in the architecture review:

- Jobs are pushed onto Redis lists and popped with BLPOP, so a crash or a failed
  orchestrator hand-off loses them
  (`apps/backend/src/modules/plans/services/plans.service.ts:162-233`,
  `packages/durable-job-runtime/src/index.ts:215-254`) (P6).
- Approving a plan (`plans.controller.ts:364-490`) and build mode (`:93-190`)
  create a `code_generation` row with no project, so there is nothing to edit
  later and no history (P5).
- Restore enqueues a new restore job and a new sandbox on every click and never
  kills the previous sandbox (`plans.controller.ts:594-646`) (P6, P7).
- The codegen SSE route reads terminal state, then subscribes, losing events in
  between, with no resume (`plans.controller.ts:494-566`) (P6).
- The history query loads every column of every generation, including the full
  XML and two jsonb copies of the code (`plans.service.ts:95-101`) (P7).
- `GET /api/code-generations/:id` returns the pre-repair XML
  (`plans.controller.ts:568-592`), so the code view differs from the running
  preview (P7).
- The controller is 647 lines of mixed concerns, which `.claude/CLAUDE.md` lists
  as debt.

When this task is done: every existing endpoint keeps its request/response
contract (plus additive `projectId`/`turnId` fields), but plan jobs go to the
durable `stream:jobs:plan`, approve/build mode create **project + thread +
create-turn + code_generation** in one transaction and enqueue a durable
`codegen.create` job, restore becomes an idempotent `preview.ensure` (with lazy
backfill of old generations into projects), the codegen SSE is resumable, the
history query selects explicit columns, the code view is built from the
project's HEAD revision, and the controller is thin.

## Requirements

- **R1** (P6) When a user submits `POST /api/plans` in plan mode, the plan
  submission service shall insert the plan row as today, enqueue a durable job
  on `stream:jobs:plan` with envelope `jobId` = the plan's `jobId` and payload
  `{ kind: 'plan.generate', planId, userId, prompt, techStack, mode, createdAt }`,
  publish a `queued` `PlanStreamEvent` on `plans:events`, and answer `202` with
  the same body as today.
- **R2** (P6) If enqueueing the plan job fails, then the plan submission service
  shall mark the plan `failed` with the Redis error message and answer `503`
  with `Plan queue is unavailable. Start Redis and try again.`.
- **R3** (P5) When a user approves a completed, valid plan that has no active or
  completed generation (or submits in build mode), the generation start service
  shall, in one database transaction, create (or reuse the plan's existing
  head-less) project, its `Main` thread, a turn
  `{ kind: 'create', status: 'queued', userMessage: prompt, planId, codeGenerationId }`
  and a `code_generation` row
  `{ status: 'queued', projectId, turnId, jobId: turn.jobId }`.
- **R4** (P6) After that transaction commits, the generation start service shall
  enqueue a `codegen.create` job (envelope `jobId` = turn `jobId`, payload per
  spec 00 § B), publish the legacy `queued` event on
  `stream:events:codegen:{codeGenerationId}` and `turn_queued` on the project
  stream, and answer with today's body plus `codeGeneration.projectId` and
  `codeGeneration.turnId` (`202` for approve and build mode).
- **R5** (P6) If enqueueing the `codegen.create` job fails, then the generation
  start service shall mark the `code_generation` row and the turn `failed` (turn
  reason `internal_error`) and answer `503` with
  `Code generation queue is unavailable. Start Redis and try again.`.
- **R6** (P6) Before creating a generation, the generation start service shall
  call `assertUserCanStartAnotherGeneration(userId)` and let its
  `TooManyRequestsError` (429) pass through.
- **R7** (P5) When an approved plan already has a `queued`, `assigned`,
  `running` or `completed` generation, the approve endpoint shall return that
  generation exactly as today (`plans.controller.ts:397-436`) without creating
  anything.
- **R8** (P6) When a user calls `POST /api/code-generations/:id/restore-preview`
  for their completed generation, the preview restore service shall enqueue
  `preview.ensure` for the linked project's head revision with
  `jobId = buildPreviewEnsureJobId(projectId, headRevisionId)`,
  `deduplicateForSeconds = PREVIEW_ENSURE_DEDUPLICATE_SECONDS` and
  `reason: 'legacy_restore'`, and answer `202` with today's enriched body;
  repeated clicks within the deduplication window enqueue nothing new.
- **R9** (P5) If the completed generation has no `projectId`, then the legacy
  project backfill service shall load its legacy code (S3 key, else
  `artifact_xml`, else `files` jsonb), create project, thread and a `running`
  create turn, claim the row with
  `UPDATE code_generation SET project_id, turn_id WHERE id = $1 AND project_id IS NULL`,
  commit revision 1 (`source: 'create'`, parent `null`) and complete the turn,
  before the restore continues.
- **R10** (P6) If two backfills of the same generation race, then the legacy
  project backfill service shall keep exactly one project (the claim that
  updated a row wins; the loser rolls back its transaction and reuses the
  winner's project).
- **R11** (P7) If the legacy code cannot be loaded or parsed or the commit
  fails, then the legacy project backfill service shall mark its turn `failed`
  (`internal_error`) and the restore shall answer `409` with
  `Stored project artifact is unavailable.`.
- **R12** (P6) When a client opens `GET /api/code-generations/:id/events`, the
  codegen events SSE service shall stream with `streamResumableEventsToResponse`
  over `stream:events:codegen:{id}` and channel `codegen:events`, passing as
  `eventsToSendWhenStreamIsEmpty` the terminal `completed`/`error` event built
  exactly as `plans.controller.ts:528-551` builds it (empty list when the row is
  not terminal).
- **R13** (P7) When a user loads `GET /api/code-generations/:id` and the row has
  a project with a head revision, the code generation read service shall set
  `files` to the head revision's files and `artifactXml` to
  `serializeFilesAsBoltArtifactXml` of them (so the code view equals the running
  preview), and add `projectId` and `turnId`; otherwise it shall hydrate the
  legacy artifact as today.
- **R14** (P7) The code generations repository shall load the plans-history list
  with only the columns `id, plan_id, status, artifact_s3_key, project_id` plus
  the booleans `artifact_xml IS NOT NULL` and
  `files IS NOT NULL AND jsonb_array_length(files) > 0`, never the XML or jsonb
  bodies.
- **R15** (P7) The plans module shall treat a stored artifact as ready when the
  generation is `completed` and it has a `projectId`, an S3 key, legacy XML or
  legacy files.
- **R16** (P3) The code generation response service shall return
  `sandboxControl.heartbeatIntervalMs = env.previewHeartbeatIntervalMs`.
- **R17** (P6) The plans routes shall apply `rateLimitRequests('plans.create')`
  to `POST /api/plans`, `rateLimitRequests('plans.approve')` to
  `POST /api/plans/:id/approve` and `rateLimitRequests('codegen.restore')` to
  `POST /api/code-generations/:id/restore-preview`, before validation.
- **R18** (P6) If a request has no session user, then every plans-module route
  shall answer `401`, and another user's plan or generation shall answer `404`
  as today.

## Decisions

- Keep every response shape; only add fields (`projectId`, `turnId`). Web and
  mobile are not changed by this spec (P11).
- The plan orchestrator stops routing (spec 16), so the backend publishes the
  plan `queued` event itself on the existing pub/sub channel `plans:events`,
  which the plan orchestrator still fans out to WebSockets (D12).
- The legacy codegen `queued` event is published through
  `backendEventPublisher.publishLegacyCodegenEventSafely` (stream +
  `codegen:events` channel); the codegen orchestrator WebSocket keeps working
  because it ignores the extra `streamId`/`streamKey` fields.
- Approve reuses the plan's existing project when one exists with
  `origin_plan_id = plan.id` and `head_revision_id IS NULL` (a previous failed
  create), so failed attempts do not leave empty duplicate projects.
- Backfilled revisions contain only the generated files from the legacy
  artifact; the starter files are already inside the E2B template, so the
  preview still runs. New generations (spec 06) store the full app.
- Backfill is lazy: only restore triggers it; `GET /api/code-generations/:id`
  stays read-only and falls back to the legacy hydrate for unlinked rows. No
  bulk migration job, no downtime.
- `code-generation-events.service.ts` is deleted in this spec: after this change
  nothing imports it and the file is owned by this spec (spec 99 does not need
  to touch it).
- The `PlanRepository` moves out of `plans.service.ts:33-160` into
  `repositories/plans.repository.ts` and
  `repositories/code-generations.repository.ts` (the debt named in
  `.claude/CLAUDE.md`). The project-creation transaction lives in
  `repositories/generation-start.repository.ts`.
- Cross-spec functions are injected with production defaults: `planJobQueue`,
  `codegenJobQueue`, `previewJobQueue` (spec 01 behind spec 00 wiring),
  `revisionStore` (spec 03), `parseBoltArtifactXml` /
  `serializeFilesAsBoltArtifactXml` (spec 02), `streamResumableEventsToResponse`
  (spec 10), `assertUserCanStartAnotherGeneration` and `rateLimitRequests` (spec
  14).

## Contracts

Shared shapes (job payloads, events, `CodeGeneration.projectId/turnId`, queue
names, key builders) come from spec 00. New shapes introduced here:

```ts
// apps/backend/src/modules/plans/repositories/code-generations.repository.ts
export type CodeGenerationHistoryRow = {
  id: string;
  planId: string;
  status: string;
  artifactS3Key: string | null;
  projectId: string | null;
  hasArtifactXml: boolean;
  hasFiles: boolean;
};
export type CodeGenerationDetailRow = typeof codeGeneration.$inferSelect; // single-row reads only (legacy hydrate needs xml/files)
export interface CodeGenerationsRepository {
  listCodeGenerationHistoryForUser(
    userId: string
  ): Promise<CodeGenerationHistoryRow[]>; // newest first
  findCodeGenerationForUser(input: {
    userId: string;
    codeGenerationId: string;
  }): Promise<CodeGenerationDetailRow | null>;
  findLatestCodeGenerationForPlan(input: {
    userId: string;
    planId: string;
  }): Promise<CodeGenerationDetailRow | null>;
  markCodeGenerationAsQueueFailed(input: {
    codeGenerationId: string;
    message: string;
  }): Promise<void>;
}

// apps/backend/src/modules/plans/repositories/generation-start.repository.ts
export type CreatedGenerationRecords = {
  project: {
    id: string;
    name: string;
    techStack: string;
    headRevisionId: string | null;
  };
  threadId: string;
  turn: { id: string; jobId: string };
  codeGeneration: CodeGenerationDetailRow;
};
export interface GenerationStartRepository {
  createProjectThreadTurnAndCodeGeneration(input: {
    userId: string;
    planId: string;
    projectName: string;
    techStack: string;
    prompt: string;
    codeGenerationId: string;
    turnId: string;
    jobId: string;
  }): Promise<CreatedGenerationRecords>; // one transaction; reuses head-less project of the plan
  markGenerationStartFailed(input: {
    codeGenerationId: string;
    turnId: string;
    message: string;
  }): Promise<void>;
  findProjectHead(projectId: string): Promise<{
    id: string;
    headRevisionId: string | null;
    techStack: string;
    name: string;
  } | null>;
  createBackfillProjectAndClaimCodeGeneration(input: {
    userId: string;
    codeGenerationId: string;
    planId: string;
    projectName: string;
    techStack: string;
    prompt: string;
    turnId: string;
    jobId: string;
  }): Promise<
    | { status: 'claimed'; projectId: string; threadId: string; turnId: string }
    | { status: 'already_linked'; projectId: string }
  >;
  completeBackfillTurn(input: {
    turnId: string;
    resultRevisionId: string;
  }): Promise<void>;
  failBackfillTurn(input: { turnId: string; message: string }): Promise<void>;
}

// apps/backend/src/modules/plans/repositories/plans.repository.ts — PlanRepository moved as-is (createPlan,
// markPlanQueueFailed, getLatestPlan, getPlans, getPlanById) with explicit column selects.
```

Services (each a class with injected dependencies and an exported production
instance):

```ts
// services/plan-submission.service.ts
class PlanSubmissionService {
  submitPlanRequest(input: {
    userId: string;
    payload: CreatePlanInput;
  }): Promise<PlanSubmissionResult>; // body of today's 202
}
// services/generation-start.service.ts
class GenerationStartService {
  startGenerationForApprovedPlan(input: {
    userId: string;
    planId: string;
  }): Promise<{ statusCode: 200 | 202; message: string; data: unknown }>;
  startGenerationForBuildMode(input: {
    userId: string;
    payload: CreatePlanInput;
  }): Promise<{ statusCode: 202; message: string; data: unknown }>;
}
// services/preview-restore.service.ts
class PreviewRestoreService {
  restorePreviewForCodeGeneration(input: {
    userId: string;
    codeGenerationId: string;
  }): Promise<unknown>; // today's enriched body
}
// services/legacy-project-backfill.service.ts
class LegacyProjectBackfillService {
  ensureProjectForCompletedCodeGeneration(input: {
    userId: string;
    record: CodeGenerationDetailRow;
    plan: {
      id: string;
      prompt: string;
      techStack: string;
      generatedPlan: unknown;
    };
  }): Promise<{ projectId: string; headRevisionId: string }>;
}
// services/codegen-events-sse.service.ts
class CodegenEventsSseService {
  streamCodeGenerationEvents(input: {
    request: Request;
    response: Response;
    userId: string;
    codeGenerationId: string;
  }): Promise<void>;
}
// services/code-generation-read.service.ts
class CodeGenerationReadService {
  getCodeGenerationForUser(input: {
    userId: string;
    codeGenerationId: string;
  }): Promise<unknown>; // enriched body + projectId/turnId
}
```

Messages and payloads written by this spec:

```ts
// plans:events (pub/sub, raw PlanStreamEvent — unchanged shape)
{ type: 'queued', jobId, planId, message: 'Plan request queued.', createdAt }
// stream:events:codegen:{id} + codegen:events (legacy CodeGenerationStreamEvent)
{ type: 'queued', jobId, codeGenerationId, planId, message: 'Code generation queued.', createdAt }
// stream:events:project:{projectId}
{ type: 'turn_queued', projectId, turnId, kind: 'create', createdAt }
```

Log stages (ids only): `backend.plan.submit.queued|enqueue_failed`,
`backend.generation.start.created|queued|enqueue_failed|already_exists`,
`backend.restore.preview.queued|duplicate|backfill_failed`,
`backend.backfill.started|claimed|already_linked|committed|failed`,
`backend.codegen.read.from_head|legacy_hydrate`.

## Changes

1. `apps/backend/src/modules/plans/repositories/plans.repository.ts` (new) —
   `PlanRepository` moved from `plans.service.ts:33-160` (plan methods only),
   every `select()` replaced by an explicit column list; export
   `planRepository`.
2. `apps/backend/src/modules/plans/repositories/code-generations.repository.ts`
   (new) — per Contracts. `listCodeGenerationHistoryForUser` uses
   `sql<boolean>\`${codeGeneration.artifactXml} IS NOT NULL\`` and `sql<boolean>\`${codeGeneration.files}
   IS NOT NULL AND jsonb_array_length(${codeGeneration.files}) >
   0\``, ordered `created_at DESC`(index`code_generation_user_created_idx`).
3. `apps/backend/src/modules/plans/repositories/generation-start.repository.ts`
   (new) — `createProjectThreadTurnAndCodeGeneration` inside `db.transaction`:
   Step 1 find `project` with
   `origin_plan_id = planId AND user_id = userId AND head_revision_id IS NULL AND archived_at IS NULL`
   → reuse it and its oldest thread, else insert project (`id randomUUID`,
   `name`, `techStack`, `originPlanId`) and thread `{ title: 'Main' }`; Step 2
   insert `code_generation` first with `turnId` (so the turn FK target exists),
   then the turn
   `{ kind 'create', status 'queued', jobId, userMessage: prompt, planId, codeGenerationId }`;
   a `23505` on the turn means another generation is active → throw
   `ConflictError('A generation for this project is already in progress.')`.
   `createBackfillProjectAndClaimCodeGeneration` inside one transaction: insert
   project/thread/turn (`kind 'create'`, `status 'running'`,
   `started_at now()`), then
   `UPDATE code_generation SET project_id, turn_id, updated_at WHERE id = $1 AND project_id IS NULL RETURNING id`;
   zero rows → throw an internal `BackfillLostRaceError` so drizzle rolls back,
   catch it outside the transaction, re-read the row and return
   `{ status: 'already_linked', projectId }`. Status writes on turns are
   conditional (`WHERE status IN ('queued','running')`).
4. `apps/backend/src/modules/plans/services/plans.service.ts` — shrink to thin
   re-exports used by other services (or delete if nothing imports it; state the
   result in the PR). No repository code remains here.
5. `apps/backend/src/modules/plans/services/artifact-storage.service.ts` —
   `isStoredArtifactReady(record: { status; projectId?; artifactS3Key?; hasArtifactXml?; artifactXml?; files?; hasFiles? })`
   per R15; `hydrateCodeGenerationArtifact` unchanged (legacy path).
6. `apps/backend/src/modules/plans/services/code-generation-response.service.ts`
   — `heartbeatIntervalMs: env.previewHeartbeatIntervalMs` (R16); the enriched
   `codeGeneration` keeps `projectId`/`turnId`.
7. `apps/backend/src/modules/plans/services/plan-submission.service.ts` (new) —
   R1/R2. Steps: `createPlan` (status `queued` with jobId), create plan stream
   token (today's code at `plans.controller.ts:245-256`),
   `planJobQueue.enqueueJob({ jobId, payload })`, on failure
   `markPlanQueueFailed` +
   `ServiceUnavailableError('Plan queue is unavailable. Start Redis and try again.')`,
   publish the `queued` plan event with an injected `publishPlanEvent`
   (production:
   `createRedisJsonClient(env.redisUrl).publishJson(PLAN_EVENTS_CHANNEL, event)`
   wrapped in try/catch + log), return `{ plan, jobId, planId, stream }`.
8. `apps/backend/src/modules/plans/services/generation-start.service.ts` (new) —
   R3–R7. Shared private method
   `createAndEnqueueGeneration({ userId, plan, generatedPlan, queryMeaning })`:
   Step 1 quota; Step 2 ids (`codeGenerationId`, `turnId`, `jobId` via injected
   `createId`); Step 3 repository transaction; Step 4 enqueue `codegen.create`
   `{ kind, projectId, threadId, turnId, codeGenerationId, planId, userId, prompt, techStack, mode, generatedPlan, queryMeaning }`;
   failure → `markGenerationStartFailed` + 503 (R5); Step 5 publish legacy
   `queued` and project `turn_queued`; Step 6 build today's response
   (`codeGenerationResponseService.enrichForResponse`, stream token +
   `planStreamUrlService.getCodeGenerationStreamUrl`).
   `startGenerationForApprovedPlan` keeps today's guards in order (404
   `Plan not found.`, 400 `Plan must be completed before approval.`, 400
   `Plan does not have generated content.`, 400
   `Invalid plans cannot be approved.`) — throw `BadRequestError` with the same
   messages instead of writing the response in the controller — then the
   existing-generation branch (R7, status 200
   `Code generation already exists.`), then `createAndEnqueueGeneration` (202
   `Code generation queued.`). `startGenerationForBuildMode` inserts the parent
   plan in `saved` state (today's `:111-113`) and uses the stub plan of
   `:120-124`; project name = `prompt.slice(0, 80) || 'Build request'`;
   approve's project name = `generatedPlan.title`.
9. `apps/backend/src/modules/plans/services/legacy-project-backfill.service.ts`
   (new) — R9–R11. Steps: Step 1 `loadLegacyArtifactFiles(record)`:
   `artifactS3Key` + S3 configured → `downloadArtifactXml` →
   `parseBoltArtifactXml(xml).files`; else `artifactXml` → parse; else `files`
   jsonb array of `{ path, content }`; empty → `LegacyArtifactUnavailableError`.
   Step 2 `createBackfillProjectAndClaimCodeGeneration`; `already_linked` →
   return the existing project's head (if head is null →
   `LegacyArtifactUnavailableError`). Step 3
   `revisionStore.commitRevision({ projectId, turnId, parentRevisionId: null, source: 'create', techStack, title: plan generatedPlan title or prompt slice, files })`.
   Step 4 `completeBackfillTurn`. Any error after Step 2 → `failBackfillTurn` +
   `LegacyArtifactUnavailableError`. The restore service maps that error to
   `ConflictError('Stored project artifact is unavailable.')`.
10. `apps/backend/src/modules/plans/services/preview-restore.service.ts` (new) —
    R8. Steps: find row (404 `Code generation not found.`); not ready (R15) →
    `BadRequestError('Stored project artifact is not ready yet.')`; no `jobId` →
    `BadRequestError('Code generation job metadata is unavailable.')`; ensure
    project (backfill when `projectId` null);
    `previewJobQueue.enqueueJob({ jobId: buildPreviewEnsureJobId(projectId, head), deduplicateForSeconds: PREVIEW_ENSURE_DEDUPLICATE_SECONDS, payload: { kind: 'preview.ensure', projectId, userId, revisionId: head, triggeredByTurnId: null, reason: 'legacy_restore' } })`;
    throw →
    `ServiceUnavailableError('Preview restore queue is unavailable. Start Redis and try again.')`;
    `duplicate` → log `backend.restore.preview.duplicate`; return the body from
    `CodeGenerationReadService` (today's shape).
11. `apps/backend/src/modules/plans/services/codegen-events-sse.service.ts`
    (new) — R12. Owner check (404 `Code generation not found.`),
    `buildTerminalEventsForLegacyRow(record)` (copied logic of
    `plans.controller.ts:530-551`, `filesCount`/`actionsCount` from jsonb when
    present, else `0`), last event id from `Last-Event-ID` header or
    `?lastEventId=` (ignored unless `^\d+-\d+$`), call the injected
    `streamResumableEventsToResponse`.
12. `apps/backend/src/modules/plans/services/code-generation-read.service.ts`
    (new) — R13. Head path:
    `revisionStore.loadRevisionFiles({ projectId, revisionId: head })` → `files`
    (with `language` from the injected `getLanguageFromFilePath`) and
    `artifactXml = serializeFilesAsBoltArtifactXml({ artifactId: codeGenerationId, title: project.name, files })`;
    S3/store errors → log and fall back to legacy hydrate; else
    `hydrateCodeGenerationArtifact`. Then `enrichForResponse` with the plan.
13. `apps/backend/src/modules/plans/services/code-generation-events.service.ts`
    — delete (no importer remains after Change 11).
14. `apps/backend/src/modules/plans/controllers/plans.controller.ts` — rewrite
    as thin controllers (session → one service call → `ResponseWriter`);
    `getPlansController` uses `listCodeGenerationHistoryForUser` through the
    plans service mapping; target under 250 lines. Optional split into
    `plan-generation.controller.ts` and `code-generation.controller.ts` in the
    same folder.
15. `apps/backend/src/modules/plans/routes/plans.routes.ts` — R17 middleware
    order: `rateLimitRequests(...)`, `validateRequest(...)`,
    `asyncHandler(...)`.
16. Tests (new): `services/plan-submission.service.test.ts`,
    `services/generation-start.service.test.ts`,
    `services/preview-restore.service.test.ts`,
    `services/legacy-project-backfill.service.test.ts`,
    `services/codegen-events-sse.service.test.ts`,
    `services/code-generation-read.service.test.ts`,
    `services/artifact-storage.service.test.ts`,
    `services/code-generation-response.service.test.ts`,
    `repositories/__tests__/in-memory-plans-module-repositories.ts` (plans, code
    generations, generation start — with the one-active-turn and claim rules),
    `repositories/generation-start.repository.integration.test.ts` and
    `repositories/code-generations.repository.integration.test.ts` (skip without
    Postgres), `routes/plans.routes.test.ts` (401 without session, middleware
    order).
17. `docs/learn/13-moving-old-endpoints-onto-the-new-model.md` (new).

## Edge cases

- **E1** Redis down at plan submit → plan `failed`, 503 (R2).
- **E2** Approve twice quickly → second approve sees the queued generation and
  returns it (R7); if both pass the check at once, the turn unique index makes
  the second transaction fail → 409
  `A generation for this project is already in progress.` (R3).
- **E3** Approve after a failed generation → reuses the head-less project, new
  turn and code_generation (R3).
- **E4** Codegen queue down after the transaction → codegen and turn `failed`,
  503, quota slot freed (R5).
- **E5** User over quota → 429, nothing created (R6).
- **E6** Restore clicked five times in 10 s → one `preview.ensure` job
  (deduplicated), five 202 responses (R8).
- **E7** Restore of a generation created before this feature (no project) →
  backfilled once, then ensured (R9).
- **E8** Two restores of the same old generation at the same moment → one
  project, both enqueue the same deduplicated ensure (R10).
- **E9** Old generation whose S3 object is gone and with no XML/files → 409
  `Stored project artifact is unavailable.`, turn failed (R11).
- **E10** SSE for an old completed generation (no stream) → one `completed`
  event, then pings (R12).
- **E11** SSE reconnect with `Last-Event-ID` mid-generation → only later chunks
  (R12).
- **E12** GET of a generation whose head is a repair revision → files and XML of
  the repaired code (R13).
- **E13** Revision store down on GET → legacy hydrate fallback, still 200 (R13).
- **E14** Another user's plan or generation id → 404 (R18).
- **E15** History list of a user with 200 generations → no XML or jsonb bodies
  read (R14).

## Test plan

- **TP01** (R1) Submitting a plan stores it, enqueues a `plan.generate` job with
  the plan's job id, publishes the queued plan event and returns today's body →
  queued job, published event, response data ·
  `apps/backend/src/modules/plans/services/plan-submission.service.test.ts`
- **TP02** (R2, E1) A failing plan queue marks the plan failed and answers
  service unavailable → plan status, `ServiceUnavailableError` message ·
  `apps/backend/src/modules/plans/services/plan-submission.service.test.ts`
- **TP03** (R3, R4) Approving a completed plan creates project, thread, create
  turn and code generation together, enqueues `codegen.create` with all ids and
  publishes the legacy queued and project turn_queued events → repository
  records, job payload, two streams ·
  `apps/backend/src/modules/plans/services/generation-start.service.test.ts`
- **TP04** (R3, E3) Approving after a failed generation reuses the head-less
  project → same project id, new turn ·
  `apps/backend/src/modules/plans/services/generation-start.service.test.ts`
- **TP05** (R4) Build mode creates a saved parent plan, a project named from the
  prompt and enqueues a create job with the stub plan → records and payload ·
  `apps/backend/src/modules/plans/services/generation-start.service.test.ts`
- **TP06** (R5, E4) A failing codegen queue marks the generation and turn failed
  and answers service unavailable → statuses, error message ·
  `apps/backend/src/modules/plans/services/generation-start.service.test.ts`
- **TP07** (R6, E5) A quota function that throws stops generation before any
  record is created → `TooManyRequestsError`, repositories empty ·
  `apps/backend/src/modules/plans/services/generation-start.service.test.ts`
- **TP08** (R7, E2) Approving a plan with an existing completed generation
  returns it with status 200 and creates nothing → statusCode, record count ·
  `apps/backend/src/modules/plans/services/generation-start.service.test.ts`
- **TP09** (R3, E2) Today's approval guards still answer with today's messages →
  `BadRequestError`/`NotFoundError` messages ·
  `apps/backend/src/modules/plans/services/generation-start.service.test.ts`
- **TP10** (R8, E6) Restoring twice enqueues one deduplicated `preview.ensure`
  for the head revision with reason `legacy_restore` and returns today's body
  both times → one queued job, two responses ·
  `apps/backend/src/modules/plans/services/preview-restore.service.test.ts`
- **TP11** (R9, E7) Restoring an old generation backfills a project from its
  legacy XML, commits revision 1 and then enqueues ensure for it → store head,
  turn completed, job revision id ·
  `apps/backend/src/modules/plans/services/legacy-project-backfill.service.test.ts`
- **TP12** (R10, E8) A backfill that loses the claim reuses the winner's project
  → one project, `already_linked` path ·
  `apps/backend/src/modules/plans/services/legacy-project-backfill.service.test.ts`
- **TP13** (R11, E9) A generation without any stored code fails the backfill
  turn and the restore answers the unavailable conflict → turn failed,
  `ConflictError('Stored project artifact is unavailable.')` ·
  `apps/backend/src/modules/plans/services/preview-restore.service.test.ts`
- **TP14** (R12, E10) The legacy SSE passes the codegen stream key, channel and
  the terminal completed event for an old completed row, and an empty list for a
  running row → arguments received by the injected streamer ·
  `apps/backend/src/modules/plans/services/codegen-events-sse.service.test.ts`
- **TP15** (R12, E11) The legacy SSE forwards a valid `Last-Event-ID` and
  ignores a malformed one → `lastEventId` argument ·
  `apps/backend/src/modules/plans/services/codegen-events-sse.service.test.ts`
- **TP16** (R13, E12) Reading a generation with a project head returns the head
  files and Bolt XML built from them plus project and turn ids → files,
  artifactXml, ids ·
  `apps/backend/src/modules/plans/services/code-generation-read.service.test.ts`
- **TP17** (R13, E13) A failing revision store falls back to the legacy artifact
  → legacy XML returned ·
  `apps/backend/src/modules/plans/services/code-generation-read.service.test.ts`
- **TP18** (R15) Readiness is true for a completed row with a project, an S3
  key, legacy XML or files, and false for a running row → booleans ·
  `apps/backend/src/modules/plans/services/artifact-storage.service.test.ts`
- **TP19** (R16) The sandbox control block carries the preview heartbeat
  interval from env → `heartbeatIntervalMs` ·
  `apps/backend/src/modules/plans/services/code-generation-response.service.test.ts`
- **TP20** (R14, E15) The history query returns booleans for XML/files and never
  the bodies (skips without Postgres) → row keys ·
  `apps/backend/src/modules/plans/repositories/code-generations.repository.integration.test.ts`
- **TP21** (R3, R10) The generation-start transaction rolls back on a duplicate
  active turn and the backfill claim updates only an unlinked row (skips without
  Postgres) → row counts ·
  `apps/backend/src/modules/plans/repositories/generation-start.repository.integration.test.ts`
- **TP22** (R17, R18) Plans routes answer 401 without a session, run the rate
  limiter before validation, and answer 404 for another user's generation →
  status codes and middleware order observed through a recording limiter ·
  `apps/backend/src/modules/plans/routes/plans.routes.test.ts`
- **TP23** (R3, E2) Two first-time approves of the same plan run in parallel
  with no project yet → one project, one code generation succeeds, the other
  transaction fails with the in-progress conflict (skips without Postgres) → row
  counts, `ConflictError` ·
  `apps/backend/src/modules/plans/repositories/generation-start.repository.integration.test.ts`
- **TP24** (R8, R11) Restoring a row linked to a project that is missing or has
  no head revision answers the unavailable conflict and enqueues nothing →
  `ConflictError('Stored project artifact is unavailable.')`, zero jobs ·
  `apps/backend/src/modules/plans/services/preview-restore.service.test.ts`
- **TP25** (R13) Reading a failed generation whose reused project has a head
  from a later generation returns the row's own legacy artifact, not the head
  files (default of Q5) → legacy files, no head XML ·
  `apps/backend/src/modules/plans/services/code-generation-read.service.test.ts`
- **TP26** (R9) A backfill whose S3 download throws but which has legacy XML
  commits revision 1 from the XML → revision files ·
  `apps/backend/src/modules/plans/services/legacy-project-backfill.service.test.ts`
- **TP27** (R14) The history query gives `hasFiles: false` for rows whose
  `files` jsonb is an object or `null` instead of failing (skips without
  Postgres) → row booleans ·
  `apps/backend/src/modules/plans/repositories/code-generations.repository.integration.test.ts`
- **TP28** (R1, R4) A failing event publish after a successful enqueue still
  answers with today's body and leaves the plan, generation and turn queued →
  response data, stored statuses ·
  `apps/backend/src/modules/plans/services/plan-submission.service.test.ts`,
  `apps/backend/src/modules/plans/services/generation-start.service.test.ts`

## Out of scope

- Consuming the durable plan and codegen jobs — specs 15 and 06.
- Writing sandbox events for restored previews — spec 08 (legacy mirror on the
  codegen stream).
- Changing web or mobile — spec 17 (web, optional).
- A bulk backfill script for every old generation — not needed (lazy); spec 99
  may add one if wanted.
- Adding `projectId` to `PlanCodeGenerationSummary` in the plans list — needs a
  spec 00 type change (see Q1).

## Open questions

- **Q1** Spec 00 does not add `projectId` to `PlanCodeGenerationSummary`
  (`packages/shared-types/src/index.ts:404-409`), so the plans list cannot link
  to the project yet. — default: leave the list unchanged; the project id is
  available from `GET /api/code-generations/:id` — blocks: nothing.
- **Q2** Should `GET /api/code-generations/:id` also trigger the lazy backfill
  for old rows? — default: no, only restore does (keeps GET read-only) — blocks:
  nothing.
- **Q3** (edge-case-finder) A losing backfill that re-reads the project while
  the winner is still committing revision 1 sees `head = null`; Change 9 answers
  409 but E8 says both restores enqueue the same ensure. — default: 409
  `Stored project artifact is unavailable.` (the client retries); never fail the
  winner's turn — blocks: nothing.
- **Q4** (edge-case-finder) The backfill claim commits, then `commitRevision`
  fails: the row stays linked to a head-less project, so the next restore skips
  backfill. — default: restore answers 409 (TP24); a retry that recommits is
  left to spec 99 — blocks: nothing.
- **Q5** (edge-case-finder) A failed row in a reused project would serve a later
  generation's head files under R13. — default: only `completed` rows take the
  head path (TP25) — blocks: nothing.
- **Q6** (edge-case-finder) On `GET /api/code-generations/:id`, when the
  revision store and the S3 download both fail and the row has no XML, today's
  hydrate rethrows (500). — default: keep today's behaviour — blocks: nothing.
- **Q7** (edge-case-finder) `GET /api/plans/:id` and
  `GET /api/code-generations/:id` answer `200` with `null` for another user's id
  today, not 404. — default: keep that contract (R18's 404 applies to the events
  and restore routes); TP22 checks 404 only on those — blocks: nothing.
- **Q8** (feature-tdd) The Contracts section names each service's methods but
  not its constructor. — default: each service takes one dependencies object
  whose keys are the names in Decisions and Contracts (`planRepository`,
  `codeGenerationsRepository`, `generationStartRepository`, `planJobQueue`,
  `codegenJobQueue`, `previewJobQueue`, `revisionStore`, `eventPublisher`,
  `publishPlanEvent`, `assertUserCanStartAnotherGeneration`, `createId`,
  `parseBoltArtifactXml`, `serializeFilesAsBoltArtifactXml`,
  `getLanguageFromFilePath`, `hydrateCodeGenerationArtifact`,
  `isS3ArtifactStorageConfigured`, `downloadArtifactXml`,
  `streamResumableEventsToResponse`, `legacyProjectBackfill`,
  `codeGenerationRead`), as the tests construct them; the Postgres classes are
  `PostgresCodeGenerationsRepository` and `PostgresGenerationStartRepository`,
  each taking the drizzle `database` — blocks: nothing.

## Verification

```
bun test apps/backend/src/modules/plans
bunx turbo run check-types --filter=backend
docker compose up -d postgres redis && bun test apps/backend/src/modules/plans/repositories
bunx turbo run lint --filter='!mobile' && bun run format:check && bunx turbo run check-types --filter='!mobile' && bun test && bunx turbo run build --filter='!mobile'
bash .claude/scripts/repo-checks.sh .claude/worktrees/001-architecture-revamp-13 <base-sha>
```

Manual (after wave 1 merges): approve a plan in the web app, reload the
playground mid-stream (resume works), click restore repeatedly (one sandbox).

## How to write the code (beginner-friendly rules for this spec)

Follow `../coding-style.md`, aiming for code a first-year student could read as
their first project. For this spec:

- This spec is mostly **moving** code into the right layer. Move first, then
  change behaviour, so each step is easy to review.
- Controllers become three lines of logic each: read the user, call one service
  method, write the response. All `if` checks move into services as named guards
  (`assertPlanIsReadyForApproval`, `assertCodeGenerationIsReadyForRestore`).
- Each service file does one job and is named after it (`plan-submission`,
  `generation-start`, `preview-restore`, `legacy-project-backfill`).
- The two transactions are written as numbered steps with a comment on why they
  must happen together.
- Long names over short ones: `createProjectThreadTurnAndCodeGeneration`,
  `loadLegacyArtifactFiles`, `buildTerminalEventsForLegacyRow`.

## Learning note

Write `docs/learn/13-moving-old-endpoints-onto-the-new-model.md`: what "keeping
a contract" means for old clients, a before/after picture of approve (list push
vs transaction + durable stream), why restore is now idempotent (deduplicated
job id + one sandbox per project), what lazy backfill is, and how the controller
shrank.
