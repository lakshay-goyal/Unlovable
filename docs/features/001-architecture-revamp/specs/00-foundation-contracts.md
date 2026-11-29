# Spec 00 — Foundation and contracts

Feature: 001-architecture-revamp · Task: T00 · Tier: deep · P:
P1,P6,P8,P9,P10,P12,P13 · Depends: —

> **Runs first and alone.** Merge this spec to `main` before creating any wave-1
> worktree. Every wave-1 spec (01–17) imports the shapes defined here and never
> edits the files this spec creates unless the ownership table in `workflow.md`
> gives it that file.

## Problem

Wave-1 specs must run in parallel worktrees, but today every new capability
would touch the same shared files:
`packages/database/src/schema/auth.ts:66-116`, the drizzle journal,
`packages/shared-types/src/index.ts`,
`packages/service-integrations/src/constants/queues.ts:6-14`, each service's
`config.ts`/`index.ts`, `apps/backend/src/server.ts:75-86` and `bun.lock`. Two
worktrees editing these collide. The migration history is also broken: snapshots
stop at `packages/database/drizzle/meta/0003_snapshot.json`, so the next
`db:generate` would re-emit `code_generation` (created by `0005`) and two
`prompt_plan` columns (added by `0004`).

When this task is done: all new tables exist behind clean migrations; every
shared type, queue name, job/event shape, interface, env value, route, package
and dependency exists; each function a later spec implements is a clearly named
stub that keeps today's behaviour; in-memory fakes exist for every seam; the app
boots and behaves exactly as before.

## Requirements

- **R1** (P9) The db package shall define the tables `project`, `thread`,
  `turn`, `revision`, `preview_session` and `llm_call`, their enums and indexes
  exactly as in Contracts § A, in the new file
  `packages/database/src/schema/projects.ts`, re-exported from
  `packages/database/src/schema.ts`.
- **R2** (P6) The db package shall add the nullable columns
  `code_generation.project_id` and `code_generation.turn_id`, and the indexes
  `prompt_plan(user_id, created_at)`, `code_generation(user_id, created_at)`,
  `code_generation(plan_id)` and `code_generation(project_id)`.
- **R3** (P9) When migrations run on a fresh database or on a database already
  at `0007_artifact_s3_storage`, the db package shall apply
  `0008_snapshot_catchup` (idempotent, no-op on existing objects) and
  `0009_projects_and_revisions` without error.
- **R4** (P9) The types package shall export every project DTO, job payload,
  project stream event and constant list in Contracts § B from
  `packages/shared-types/src/projects.ts`, re-exported by
  `packages/shared-types/src/index.ts`.
- **R5** (P9) The config package shall export the stream, consumer-group,
  channel names and key-builder functions in Contracts § C from
  `packages/service-integrations/src/constants/queues.ts` and the defaults in
  Contracts § C from `packages/service-integrations/src/constants/timeouts.ts`.
- **R6** (P6) When a job payload read from Redis is passed to
  `parsePlanJobPayload`, `parseCodegenJobPayload` or `parsePreviewJobPayload`,
  the config package shall return the original object if it matches the zod
  schema in Contracts § D, and otherwise throw `InvalidJobPayloadError` naming
  the first invalid field.
- **R7** (P9) The pipeline-runtime package shall export the queue, consumer,
  event-stream and lock types of Contracts § E, stub classes that throw
  `NotImplementedYetError` naming spec 01, and working in-memory fakes under
  `@repo/durable-job-runtime/testing`.
- **R8** (P9) The new packages `@repo/generated-artifact-xml` and
  `@repo/project-revisions` shall exist with the exports of Contracts § F and §
  G; stub functions throw `NotImplementedYetError` naming their owning spec;
  factory stubs return placeholder objects whose methods throw;
  `InMemoryRevisionStore` works.
- **R9** (P9) The codeGeneration app shall contain the validated service
  configuration, LLM types, sandbox gateway interface, codegen job router,
  worker event publishers, turn repository and in-memory fakes of Contracts § H.
- **R10** (P12) While only spec 00 is merged, the codeGeneration and
  planGeneration entrypoints shall keep today's behaviour: the codegen and plan
  consumer stubs run the legacy BLPOP workers, and the preview and presence
  stubs log `<name>.not_implemented_yet` and return.
- **R11** (P9) The backend shall register every route of Contracts § I; until
  its owning spec lands each controller stub shall answer `501` with a message
  naming that spec; invalid params, query or body shall answer `400` before the
  stub runs.
- **R12** (P6) The backend error handler shall answer `TooManyRequestsError`
  with `429` and a `Retry-After` header, and `NotImplementedError` with `501`.
- **R13** (P9) The backend shall provide `requireSessionUserId` (throws
  `UnauthorizedError` → 401), `requireProjectOwnedByUser` (another user's or a
  missing project → `NotFoundError` → 404), the three backend job queues and a
  backend event publisher that never throws.
- **R14** (P9) The config package shall move the stream-token secret lookup into
  `packages/service-integrations/src/plans/stream-token-secrets.ts` without
  changing which secret signs a token, and every service entrypoint shall call
  `assertRequiredSecretsArePresent('<service>')` (a no-op stub owned by spec
  14).
- **R15** (P9) The api-client package shall expose the project, turn, revision
  and preview methods of Contracts § J.
- **R16** (P9) Spec 00 shall add every new runtime dependency wave 1 needs
  (Contracts § K), so no wave-1 spec changes `bun.lock` or any `package.json`.
- **R17** (P9) Every environment variable introduced by this feature shall be
  validated in the owning service's configuration module and listed in that
  service's `apps/docker/env/.env.<Service>.example` and in `turbo.json`
  `globalEnv`.

## Decisions

- Contract-first: shapes, wiring and fakes here; behaviour in wave 1 —
  `decisions.md` D1–D3.
- Snapshot catch-up as a separate, idempotent migration `0008` generated
  **before** the schema change, then the real schema change as `0009`. The
  `IF NOT EXISTS` guards in `0008` are the single sanctioned edit of a generated
  file; `.claude/rules/data.md` is amended in this PR to say so — `decisions.md`
  OPEN item 1, `.claude/CLAUDE.md` "amend the rule in the same PR".
- `code_generation.project_id` / `turn_id` are plain indexed text columns
  without foreign keys, because a foreign key from `auth.ts` to `projects.ts`
  (which already imports `auth.ts`) creates a circular module import —
  `packages/database/src/schema/auth.ts:87`.
- `project.head_revision_id` has no foreign key (project ↔ revision would be a
  cycle); integrity is kept by the revision commit transaction (spec 03).
- Job payload parse functions return the **original** object after validation,
  so keys the schema does not list (e.g. `generatedPlan.components`) are never
  stripped — simpler than zod "loose" schemas.
- Factory stubs return placeholder objects instead of throwing, because
  production modules call factories at import time
  (`export const revisionStore = createRevisionStoreFromEnvironment()`); a
  throwing factory would crash boot — D3.
- Backend error handler moves from `server.ts:27-73` into
  `src/http/error-handler.ts` so route tests can mount a router without
  importing the whole server (which needs Postgres, Redis and Better Auth at
  import time).
- zod in new non-backend code is `4.4.3` (already hoisted, pinned by
  `apps/plan-generation-worker/package.json:20`); backend validators keep zod 3
  (`apps/backend/package.json:22`).

## Contracts

### A. Database — `packages/database/src/schema/projects.ts` (new) and additions to `auth.ts`

```ts
// packages/database/src/schema/projects.ts
import { sql } from 'drizzle-orm';
import {
  doublePrecision,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { codeGeneration, promptPlan, user } from './auth';

export const turnKindEnum = pgEnum('turn_kind', [
  'create',
  'edit',
  'repair',
  'revert',
]);
export const turnStatusEnum = pgEnum('turn_status', [
  'queued',
  'running',
  'completed',
  'failed',
  'cancelled',
]);
export const turnFailureReasonEnum = pgEnum('turn_failure_reason', [
  'llm_timeout',
  'llm_truncated',
  'llm_provider_error',
  'edit_apply_failed',
  'no_changes',
  'conflict',
  'stale_job',
  'dead_letter',
  'internal_error',
]);
export const revisionSourceEnum = pgEnum('revision_source', [
  'create',
  'edit',
  'repair',
  'revert',
]);
export const revisionBuildStatusEnum = pgEnum('revision_build_status', [
  'unknown',
  'passing',
  'failing',
]);
export const previewSessionStatusEnum = pgEnum('preview_session_status', [
  'creating',
  'ready',
  'paused',
  'stopped',
  'failed',
]);
export const llmCallPurposeEnum = pgEnum('llm_call_purpose', [
  'create',
  'edit',
  'repair',
  'edit_self_correct',
  'edit_file_rewrite',
]);
export const llmCallStatusEnum = pgEnum('llm_call_status', [
  'succeeded',
  'failed',
]);

const createdAt = () =>
  timestamp('created_at', { withTimezone: true }).defaultNow().notNull();
const updatedAt = () =>
  timestamp('updated_at', { withTimezone: true }).defaultNow().notNull();

export const project = pgTable(
  'project',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    techStack: text('tech_stack').notNull(),
    headRevisionId: text('head_revision_id'), // no FK: project <-> revision would be a cycle
    originPlanId: text('origin_plan_id').references(() => promptPlan.id, {
      onDelete: 'set null',
    }),
    designSystemKey: text('design_system_key'), // reserved for the design engine (later)
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (table) => [
    index('project_user_updated_idx').on(table.userId, table.updatedAt.desc()),
  ]
);

export const thread = pgTable(
  'thread',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id')
      .notNull()
      .references(() => project.id, { onDelete: 'cascade' }),
    title: text('title').default('Main').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index('thread_project_created_idx').on(table.projectId, table.createdAt),
  ]
);

export const turn = pgTable(
  'turn',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id')
      .notNull()
      .references(() => project.id, { onDelete: 'cascade' }),
    threadId: text('thread_id')
      .notNull()
      .references(() => thread.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    kind: turnKindEnum('kind').notNull(),
    status: turnStatusEnum('status').default('queued').notNull(),
    jobId: text('job_id').notNull().unique(),
    userMessage: text('user_message').notNull(),
    assistantSummary: text('assistant_summary'),
    planId: text('plan_id').references(() => promptPlan.id, {
      onDelete: 'set null',
    }),
    codeGenerationId: text('code_generation_id').references(
      () => codeGeneration.id,
      { onDelete: 'set null' }
    ),
    baseRevisionId: text('base_revision_id'),
    resultRevisionId: text('result_revision_id'),
    parentTurnId: text('parent_turn_id'),
    repairAttempt: integer('repair_attempt').default(0).notNull(),
    turnXmlKey: text('turn_xml_key'),
    failureReason: turnFailureReasonEnum('failure_reason'),
    errorMessage: text('error_message'),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index('turn_thread_created_idx').on(table.threadId, table.createdAt),
    index('turn_project_created_idx').on(table.projectId, table.createdAt),
    index('turn_user_status_idx').on(table.userId, table.status),
    uniqueIndex('turn_one_active_per_project_idx')
      .on(table.projectId)
      .where(sql`status in ('queued', 'running')`),
  ]
);

export const revision = pgTable(
  'revision',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id')
      .notNull()
      .references(() => project.id, { onDelete: 'cascade' }),
    number: integer('number').notNull(),
    parentRevisionId: text('parent_revision_id'),
    turnId: text('turn_id')
      .unique()
      .references(() => turn.id, { onDelete: 'set null' }),
    source: revisionSourceEnum('source').notNull(),
    snapshotKey: text('snapshot_key').notNull(),
    manifestKey: text('manifest_key').notNull(),
    patchKey: text('patch_key'),
    sha256: text('sha256').notNull(),
    bytes: integer('bytes').notNull(),
    fileCount: integer('file_count').notNull(),
    buildStatus: revisionBuildStatusEnum('build_status')
      .default('unknown')
      .notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex('revision_project_number_idx').on(
      table.projectId,
      table.number
    ),
    index('revision_project_created_idx').on(
      table.projectId,
      table.createdAt.desc()
    ),
  ]
);

export const previewSession = pgTable(
  'preview_session',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id')
      .notNull()
      .references(() => project.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    revisionId: text('revision_id'),
    sandboxId: text('sandbox_id'),
    templateAlias: text('template_alias').notNull(),
    status: previewSessionStatusEnum('status').default('creating').notNull(),
    previewUrl: text('preview_url'),
    port: integer('port'),
    packageJsonSha256: text('package_json_sha256'),
    lastHeartbeatAt: timestamp('last_heartbeat_at', { withTimezone: true }),
    errorMessage: text('error_message'),
    startedAt: timestamp('started_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    readyAt: timestamp('ready_at', { withTimezone: true }),
    pausedAt: timestamp('paused_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex('preview_session_one_active_per_project_idx')
      .on(table.projectId)
      .where(sql`status in ('creating', 'ready', 'paused')`),
    index('preview_session_status_heartbeat_idx').on(
      table.status,
      table.lastHeartbeatAt
    ),
    index('preview_session_sandbox_idx').on(table.sandboxId),
  ]
);

export const llmCall = pgTable(
  'llm_call',
  {
    id: text('id').primaryKey(),
    turnId: text('turn_id').references(() => turn.id, { onDelete: 'set null' }),
    codeGenerationId: text('code_generation_id'),
    purpose: llmCallPurposeEnum('purpose').notNull(),
    model: text('model').notNull(),
    promptVersion: text('prompt_version').notNull(),
    status: llmCallStatusEnum('status').notNull(),
    finishReason: text('finish_reason'),
    inputTokens: integer('input_tokens'),
    outputTokens: integer('output_tokens'),
    costUsd: doublePrecision('cost_usd'),
    latencyMs: integer('latency_ms').notNull(),
    timeToFirstTokenMs: integer('time_to_first_token_ms'),
    continuationCount: integer('continuation_count').default(0).notNull(),
    errorMessage: text('error_message'),
    createdAt: createdAt(),
  },
  (table) => [
    index('llm_call_turn_idx').on(table.turnId),
    index('llm_call_created_idx').on(table.createdAt),
  ]
);
```

Additions to `packages/database/src/schema/auth.ts` (additive only):

```ts
// promptPlan: add a third argument
(table) => [index('prompt_plan_user_created_idx').on(table.userId, table.createdAt.desc())]

// codeGeneration: two new columns + third argument
projectId: text('project_id'), // no FK: projects.ts imports auth.ts (avoid a module cycle)
turnId: text('turn_id'),
(table) => [
  index('code_generation_user_created_idx').on(table.userId, table.createdAt.desc()),
  index('code_generation_plan_idx').on(table.planId),
  index('code_generation_project_idx').on(table.projectId),
]
```

`packages/database/src/schema.ts` becomes
`export * from './schema/auth'; export * from './schema/projects';`.

Migrations (generated, never hand-written except the guard in step 2):

1. Before touching any schema file:
   `bun run --cwd packages/database db:generate --name snapshot_catchup` →
   `drizzle/0008_snapshot_catchup.sql` + `meta/0008_snapshot.json` + journal
   entry.
2. Edit only `0008_snapshot_catchup.sql`: `CREATE TABLE "code_generation"` →
   `CREATE TABLE IF NOT EXISTS`; each `ALTER TABLE … ADD COLUMN "x"` →
   `ADD COLUMN IF NOT EXISTS "x"`; each `ADD CONSTRAINT` wrapped in
   `DO $$ BEGIN … EXCEPTION WHEN duplicate_object THEN null; END $$;` (same
   shape as `0005_code_generation_pipeline.sql`). Add a first-line SQL comment:
   `-- Snapshot catch-up for 0004-0007 (made idempotent by hand; see docs/features/001-architecture-revamp/specs/00-foundation-contracts.md).`
3. Make the schema changes above, then
   `bun run --cwd packages/database db:generate --name projects_and_revisions` →
   `0009_projects_and_revisions.sql` + snapshot. Not edited.
4. Add `'0008_snapshot_catchup'` to `shouldBaselineMigration` in
   `packages/database/src/baseline-migrations.ts`: baseline it (return `true`)
   when `code_generation.artifact_s3_key` exists, exactly like the `0007`
   branch.

### B. Shared types — `packages/shared-types/src/projects.ts` (new)

```ts
import type {
  CodeGenerationStreamEvent,
  GeneratedCodeFile,
  GeneratedPlan,
  PlanMode,
  QueryMeaning,
  TechStack,
} from './index';

export const turnKinds = ['create', 'edit', 'repair', 'revert'] as const;
export type TurnKind = (typeof turnKinds)[number];
export const turnStatuses = [
  'queued',
  'running',
  'completed',
  'failed',
  'cancelled',
] as const;
export type TurnStatus = (typeof turnStatuses)[number];
export const turnFailureReasons = [
  'llm_timeout',
  'llm_truncated',
  'llm_provider_error',
  'edit_apply_failed',
  'no_changes',
  'conflict',
  'stale_job',
  'dead_letter',
  'internal_error',
] as const;
export type TurnFailureReason = (typeof turnFailureReasons)[number];
export const revisionSources = ['create', 'edit', 'repair', 'revert'] as const;
export type RevisionSource = (typeof revisionSources)[number];
export const revisionBuildStatuses = ['unknown', 'passing', 'failing'] as const;
export type RevisionBuildStatus = (typeof revisionBuildStatuses)[number];
export const previewSessionStatuses = [
  'creating',
  'ready',
  'paused',
  'stopped',
  'failed',
] as const;
export type PreviewSessionStatus = (typeof previewSessionStatuses)[number];
export const previewEnsureReasons = [
  'warm_for_create',
  'revision_committed',
  'user_opened_project',
  'heartbeat_resume',
  'legacy_restore',
] as const;
export type PreviewEnsureReason = (typeof previewEnsureReasons)[number];

// ----- DTOs returned by the backend -----
export type RevisionSummary = {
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
  createdAt: string;
};
export type PreviewSessionSummary = {
  id: string;
  projectId: string;
  revisionId: string | null;
  status: PreviewSessionStatus;
  previewUrl: string | null;
  lastHeartbeatAt: string | null;
  readyAt: string | null;
  pausedAt: string | null;
  errorMessage: string | null;
};
export type ProjectSummary = {
  id: string;
  name: string;
  techStack: TechStack;
  headRevisionId: string | null;
  headRevisionNumber: number | null;
  activePreviewStatus: PreviewSessionStatus | null;
  createdAt: string;
  updatedAt: string;
};
export type ProjectDetail = ProjectSummary & {
  defaultThreadId: string;
  originPlanId: string | null;
  headRevision: RevisionSummary | null;
  activePreview: PreviewSessionSummary | null;
};
export type TurnSummary = {
  id: string;
  projectId: string;
  threadId: string;
  kind: TurnKind;
  status: TurnStatus;
  userMessage: string;
  assistantSummary: string | null;
  baseRevisionId: string | null;
  resultRevisionId: string | null;
  parentTurnId: string | null;
  repairAttempt: number;
  failureReason: TurnFailureReason | null;
  errorMessage: string | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
};

// ----- Request / response bodies -----
export type CreateTurnRequestBody = { message: string; threadId?: string };
export type CreateTurnResponseData = { turn: TurnSummary; eventsUrl: string };
export type RevertRevisionResponseData = {
  turn: TurnSummary;
  revision: RevisionSummary;
};
export type RevisionFilesResponseData = {
  revision: RevisionSummary;
  files: GeneratedCodeFile[];
};
export type RevisionDiffResponseData = {
  revisionId: string;
  patch: string | null;
};
export type StopPreviewResponseData = { queued: boolean };
export type EnsurePreviewResponseData = {
  preview: PreviewSessionSummary | null;
  queued: boolean;
};
export type PreviewHeartbeatAction = 'none' | 'resume_queued' | 'ensure_queued';
export type PreviewHeartbeatResponseData = {
  preview: PreviewSessionSummary | null;
  action: PreviewHeartbeatAction;
  nextHeartbeatInMs: number;
};
export type ProjectsListResponseData = { projects: ProjectSummary[] };
export type ProjectDetailResponseData = { project: ProjectDetail };
export type TurnsListResponseData = { turns: TurnSummary[] };
export type RevisionsListResponseData = { revisions: RevisionSummary[] };

// ----- Durable job payloads (the "payload" inside a JobEnvelope) -----
export type PlanGenerateJobPayload = {
  kind: 'plan.generate';
  planId: string;
  userId: string;
  prompt: string;
  techStack: TechStack;
  mode: PlanMode;
  createdAt: string;
};
export type CodegenCreateJobPayload = {
  kind: 'codegen.create';
  projectId: string;
  threadId: string;
  turnId: string;
  codeGenerationId: string;
  planId: string;
  userId: string;
  prompt: string;
  techStack: TechStack;
  mode: PlanMode;
  generatedPlan: GeneratedPlan;
  queryMeaning: QueryMeaning | null;
};
export type CodegenEditJobPayload = {
  kind: 'codegen.edit';
  projectId: string;
  threadId: string;
  turnId: string;
  userId: string;
  baseRevisionId: string;
  userMessage: string;
  techStack: TechStack;
};
export type CodegenRepairJobPayload = {
  kind: 'codegen.repair';
  projectId: string;
  threadId: string;
  turnId: string;
  parentTurnId: string;
  userId: string;
  baseRevisionId: string;
  repairAttempt: number;
  errorText: string;
  techStack: TechStack;
};
export type CodegenJobPayload =
  | CodegenCreateJobPayload
  | CodegenEditJobPayload
  | CodegenRepairJobPayload;
export type PreviewEnsureJobPayload = {
  kind: 'preview.ensure';
  projectId: string;
  userId: string;
  revisionId: string | null;
  triggeredByTurnId: string | null;
  reason: PreviewEnsureReason;
};
export type PreviewStopJobPayload = {
  kind: 'preview.stop';
  projectId: string;
  userId: string;
  reason: 'user_requested' | 'project_archived';
};
export type PreviewJobPayload = PreviewEnsureJobPayload | PreviewStopJobPayload;

// ----- Project event stream (stream:events:project:{projectId}) -----
export type EditApplyStrategy =
  | 'exact'
  | 'whitespace'
  | 'fuzzy'
  | 'self_correct'
  | 'file_rewrite'
  | 'create'
  | 'delete';
export type PreviewProgressStatus =
  | PreviewSessionStatus
  | 'installing'
  | 'starting'
  | 'applying';
export type ProjectStreamEvent =
  | {
      type: 'turn_queued';
      projectId: string;
      turnId: string;
      kind: TurnKind;
      createdAt: string;
    }
  | {
      type: 'turn_started';
      projectId: string;
      turnId: string;
      kind: TurnKind;
      createdAt: string;
    }
  | {
      type: 'llm_delta';
      projectId: string;
      turnId: string;
      chunkIndex: number;
      delta: string;
      createdAt: string;
    }
  | {
      type: 'edit_applied';
      projectId: string;
      turnId: string;
      path: string;
      strategy: EditApplyStrategy;
      createdAt: string;
    }
  | {
      type: 'edit_failed';
      projectId: string;
      turnId: string;
      path: string;
      reason: string;
      createdAt: string;
    }
  | {
      type: 'revision_committed';
      projectId: string;
      turnId: string | null;
      revisionId: string;
      revisionNumber: number;
      source: RevisionSource;
      fileCount: number;
      changedPaths: string[];
      createdAt: string;
    }
  | {
      type: 'turn_completed';
      projectId: string;
      turnId: string;
      revisionId: string | null;
      summary: string | null;
      createdAt: string;
    }
  | {
      type: 'turn_failed';
      projectId: string;
      turnId: string;
      reason: TurnFailureReason;
      message: string;
      createdAt: string;
    }
  | {
      type: 'preview_status';
      projectId: string;
      revisionId: string | null;
      status: PreviewProgressStatus;
      message: string;
      createdAt: string;
    }
  | {
      type: 'preview_ready';
      projectId: string;
      revisionId: string;
      sandboxId: string;
      previewUrl: string;
      createdAt: string;
    }
  | {
      type: 'preview_failed';
      projectId: string;
      revisionId: string | null;
      message: string;
      willRepair: boolean;
      createdAt: string;
    }
  | {
      type: 'stage_log';
      projectId: string;
      turnId: string | null;
      stage: string;
      level: 'debug' | 'info' | 'warn' | 'error';
      message: string;
      createdAt: string;
    };

export type { CodeGenerationStreamEvent };
```

Additive change in `packages/shared-types/src/index.ts`: `CodeGeneration` gains
`projectId?: string | null; turnId?: string | null;`;
`PlanCodeGenerationSummary` gains `projectId?: string | null;` (so the plans
list can link to a project); append `export * from './projects';` and
`export { NotImplementedYetError } from './not-implemented-yet-error';`.

```ts
// packages/shared-types/src/not-implemented-yet-error.ts
export class NotImplementedYetError extends Error {
  constructor(
    public readonly functionName: string,
    public readonly ownerSpec: string
  ) {
    super(
      `${functionName} is not implemented yet. It is built by ${ownerSpec} of feature 001-architecture-revamp.`
    );
    this.name = 'NotImplementedYetError';
  }
}
```

### C. Names, keys and defaults — `packages/service-integrations/src/constants/queues.ts`, `timeouts.ts`

```ts
// queues.ts (append; existing constants stay)
export const PLAN_JOBS_STREAM = 'stream:jobs:plan';
export const CODEGEN_JOBS_STREAM = 'stream:jobs:codegen';
export const PREVIEW_JOBS_STREAM = 'stream:jobs:preview';
export const PLAN_WORKERS_GROUP = 'plan-workers';
export const CODEGEN_WORKERS_GROUP = 'codegen-workers';
export const PREVIEW_WORKERS_GROUP = 'preview-workers';
export const DEAD_LETTER_STREAM_SUFFIX = ':dead';
export const PROJECT_EVENTS_CHANNEL = 'project:events';
export const EVENT_STREAM_MAX_LENGTH = 5_000;

export function buildDeadLetterStreamKey(jobStreamKey: string): string {
  return `${jobStreamKey}${DEAD_LETTER_STREAM_SUFFIX}`;
}
export function buildProjectEventStreamKey(projectId: string): string {
  return `stream:events:project:${projectId}`;
}
export function buildCodegenEventStreamKey(codeGenerationId: string): string {
  return `stream:events:codegen:${codeGenerationId}`;
}
export function buildJobDeduplicationKey(
  jobStreamKey: string,
  jobId: string
): string {
  return `dedupe:${jobStreamKey}:${jobId}`;
}
export function buildPreviewLockKey(projectId: string): string {
  return `lock:preview:${projectId}`;
}
export function buildRateLimitKey(
  ruleName: string,
  subject: string,
  windowStartSeconds: number
): string {
  return `ratelimit:${ruleName}:${subject}:${windowStartSeconds}`;
}
export function buildPreviewEnsureJobId(
  projectId: string,
  revisionId: string | null
): string {
  return `preview-ensure:${projectId}:${revisionId ?? 'warm'}`;
}

// timeouts.ts (append)
export const PREVIEW_HEARTBEAT_INTERVAL_MS = 30_000;
export const PREVIEW_PRESENCE_WINDOW_MS = 90_000;
export const PREVIEW_SANDBOX_IDLE_TIMEOUT_MS = 300_000;
export const PREVIEW_PAUSED_KILL_AFTER_MS = 86_400_000;
export const PREVIEW_ENSURE_DEDUPLICATE_SECONDS = 60;
export const JOB_DEFAULT_MAX_ATTEMPTS = 3;
export const JOB_RETRY_DELAYS_MS = [2_000, 10_000, 30_000] as const;
export const JOB_DEDUPLICATE_SECONDS = 86_400;
export const EVENT_STREAM_EXPIRE_AFTER_FINISH_SECONDS = 86_400;
```

### D. Job payload validation — `packages/service-integrations/src/plans/job-schemas.ts` (new, zod 4)

```ts
export class InvalidJobPayloadError extends Error {
  /* message: `Job payload is invalid at "<path>": <zod message>` */
}
export function parsePlanJobPayload(raw: unknown): PlanGenerateJobPayload;
export function parseCodegenJobPayload(raw: unknown): CodegenJobPayload; // discriminated on "kind"
export function parsePreviewJobPayload(raw: unknown): PreviewJobPayload; // discriminated on "kind"
```

Schema rules: every field in Contracts § B is required with its primitive type;
ids are non-empty strings; `techStack` is
`z.enum(['nextjs','reactjs','react-native'])`; `mode` is
`z.enum(['plan','build'])`; `generatedPlan` is
`z.object({ title: z.string(), summary: z.string(), sections: z.array(z.unknown()) })`;
`queryMeaning` is `z.object({}).nullable()` validated loosely by type only;
`reason` and `kind` are `z.enum`/`z.literal`; `repairAttempt` is
`z.number().int().min(1)`; `revisionId` / `triggeredByTurnId` are
`z.string().min(1).nullable()`. Each function calls `safeParse`; on success it
returns `raw` cast to the payload type (unknown keys kept); on failure it throws
`InvalidJobPayloadError` built from the first issue. Exported from
`packages/service-integrations/src/plans/index.ts`.

### E. Pipeline runtime — `packages/durable-job-runtime/src/job-queue-types.ts` (new, implemented here)

```ts
import type { PipelineLogger } from './index';

export type JobEnvelope<TPayload> = {
  jobId: string;
  attempt: number;
  enqueuedAt: string;
  availableAt: string;
  traceId: string;
  payload: TPayload;
};
export type EnqueueJobInput<TPayload> = {
  jobId: string;
  payload: TPayload;
  deduplicateForSeconds?: number;
  traceId?: string;
};
export type EnqueueJobResult = {
  status: 'enqueued' | 'duplicate';
  streamEntryId: string | null;
};
export interface JobQueueProducer<TPayload> {
  enqueueJob(input: EnqueueJobInput<TPayload>): Promise<EnqueueJobResult>;
}
export type JobHandlerContext = {
  jobId: string;
  workerName: string;
  attempt: number;
  extendLease(): Promise<void>;
};
export type JobConsumerOptions<TPayload> = {
  redisUrl: string;
  streamKey: string;
  groupName: string;
  workerNamePrefix: string;
  concurrency: number;
  maxAttempts: number;
  retryDelaysMs: readonly number[];
  leaseExtendIntervalMs: number;
  reclaimIdleAfterMs: number;
  blockTimeoutMs: number;
  parsePayload(raw: unknown): TPayload;
  handleJob(
    envelope: JobEnvelope<TPayload>,
    context: JobHandlerContext
  ): Promise<void>;
  onJobDeadLettered(input: {
    envelope: JobEnvelope<TPayload> | null;
    rawEntry: string;
    errorMessage: string;
  }): Promise<void>;
  log: PipelineLogger;
  /** Tests pass a fake; production leaves it out (one real client per loop). */
  createCommandClient?: () => RedisCommandClient;
  /** Tests pass a FakeClock; production leaves it out (systemClock). */
  clock?: Clock;
  /** Tests pass an instant sleep; production leaves it out (real setTimeout). */
  sleep?: (milliseconds: number) => Promise<void>;
};
/** Throw this from a job handler when retrying cannot help (bad input, unknown kind). */
export class PermanentJobFailure extends Error {}

export type StoredStreamEvent<TEvent> = { streamId: string; event: TEvent };
/** Live pub/sub message. Readers strip streamId/streamKey before writing to a client, so live and replayed events look the same. */
export type PublishedStreamEvent<TEvent> = TEvent & {
  streamId: string;
  streamKey: string;
};
export interface JobEventStreamWriter {
  appendEvent<TEvent extends { type: string }>(input: {
    streamKey: string;
    pubSubChannel: string;
    event: TEvent;
  }): Promise<string>;
  expireStreamLater(input: {
    streamKey: string;
    afterSeconds: number;
  }): Promise<void>;
}
export interface JobEventStreamReader {
  readEventsAfter<TEvent>(input: {
    streamKey: string;
    afterStreamId: string;
    maxCount: number;
  }): Promise<StoredStreamEvent<TEvent>[]>;
  subscribeToChannel<TEvent>(input: {
    channel: string;
    onMessage(message: PublishedStreamEvent<TEvent>): void;
  }): Promise<() => Promise<void>>;
}
export type RedisLockHandle = {
  lockKey: string;
  token: string;
  extend(ttlMs: number): Promise<boolean>;
  release(): Promise<void>;
};
export interface RedisLockProvider {
  acquireLock(input: {
    lockKey: string;
    ttlMs: number;
  }): Promise<RedisLockHandle | null>;
}
export type RedisCommandClient = {
  send(command: string, args: string[]): Promise<unknown>;
  close(): void;
};
export type Clock = { now(): Date };
export const systemClock: Clock = { now: () => new Date() };
```

Stub files created here, implemented by spec 01 (signatures fixed):

```ts
// redis-command-client.ts
export function createRedisCommandClient(redisUrl: string): RedisCommandClient;
// redis-stream-job-queue.ts
export class RedisStreamJobQueue<
  TPayload,
> implements JobQueueProducer<TPayload> {
  constructor(options: {
    redisUrl: string;
    streamKey: string;
    defaultDeduplicateForSeconds: number;
    createCommandClient?: () => RedisCommandClient; // tests
    clock?: Clock; // tests
  });
}
// redis-stream-job-consumer.ts
export class RedisStreamJobConsumer<TPayload> {
  constructor(options: JobConsumerOptions<TPayload>);
  start(): Promise<void>; // resolves once loops are running
  stop(): Promise<void>; // stops reading, waits for in-flight jobs up to 30 s
}
// job-event-stream.ts
export function createJobEventStreamWriter(
  redisUrl: string,
  createCommandClient?: () => RedisCommandClient // tests
): JobEventStreamWriter;
export function createJobEventStreamReader(
  redisUrl: string,
  createCommandClient?: () => RedisCommandClient // tests (readEventsAfter only)
): JobEventStreamReader;
// redis-lock.ts
export class RedisCommandLockProvider implements RedisLockProvider {
  constructor(options: {
    redisUrl: string;
    createCommandClient?: () => RedisCommandClient; // tests
  });
}
```

Each stub method throws
`new NotImplementedYetError('<Class.method>', 'spec 01')`; the two `create…`
factories return placeholder objects whose methods throw the same error.

In-memory fakes (implemented here, exported from
`@repo/durable-job-runtime/testing` → `src/testing/index.ts`):

- `InMemoryJobQueueProducer<TPayload>` —
  `enqueuedJobs: EnqueueJobInput<TPayload>[]`; second `enqueueJob` with the same
  `jobId` returns `{ status: 'duplicate', streamEntryId: null }` until
  `forgetDeduplication(jobId)`.
- `InMemoryJobEventStream` — implements both writer and reader; ids `"1-0"`,
  `"2-0"`, …; `eventsForStream(streamKey)`; `publishedMessages`;
  `failNextAppendWith(error)`; `expiredStreams: Map<string, number>`.
- `FakeClock` — `now()`, `advanceByMilliseconds(ms)`, `setNow(date)`.
- `InMemoryRedisLockProvider` — constructor `(clock: Clock)`; honours TTL using
  the clock; `release` only frees its own token.

`packages/durable-job-runtime/src/index.ts` re-exports the types, stubs and
`PermanentJobFailure`; `package.json` exports `"."` and `"./testing"`.

### F. Artifact XML — `packages/generated-artifact-xml` (new package; owner of implementations: spec 02)

`src/artifact-xml-types.ts` (implemented here):

```ts
export type ParsedBoltFile = {
  path: string;
  content: string;
  language: string;
};
export type ParsedBoltArtifact = {
  artifactId: string | null;
  title: string | null;
  files: ParsedBoltFile[];
  shellCommands: string[];
  ignoredActionTypes: string[];
  isComplete: boolean;
  incompleteFilePath: string | null;
};
export type IncrementalBoltParserHandlers = {
  onArtifactMetadata?(metadata: {
    artifactId: string | null;
    title: string | null;
  }): Promise<void>;
  onFileCompleted?(file: ParsedBoltFile): Promise<void>;
};
export type SearchReplaceBlock = { search: string; replace: string };
export type FileEdit =
  | { operation: 'patch'; path: string; blocks: SearchReplaceBlock[] }
  | { operation: 'create'; path: string; content: string }
  | { operation: 'rewrite'; path: string; content: string }
  | { operation: 'delete'; path: string };
export type ParsedEditsResponse = {
  baseRevisionId: string | null;
  summary: string | null;
  edits: FileEdit[];
  isComplete: boolean;
  problems: string[];
};
export type SnapshotXmlInput = {
  projectId: string;
  revisionId: string;
  parentRevisionId: string | null;
  techStack: string;
  title: string;
  createdAt: string;
  files: { path: string; content: string; sha256: string }[];
};
export type ParsedRevisionSnapshot = {
  projectId: string;
  revisionId: string;
  parentRevisionId: string | null;
  techStack: string;
  title: string;
  files: { path: string; content: string }[];
};
export type TurnTranscriptXmlInput = {
  turnId: string;
  threadId: string;
  kind: string;
  baseRevisionId: string | null;
  resultRevisionId: string | null;
  userMessage: string;
  contextFilePaths: string[];
  model: string | null;
  promptVersion: string | null;
  rawModelOutput: string;
  summary: string | null;
  editOutcomes: {
    path: string;
    status: 'applied' | 'failed';
    detail: string;
  }[];
};
```

`src/index.ts` (implemented here) re-exports the types and these
functions/classes, whose stubs live in spec-02-owned files:

```ts
export function parseBoltArtifactXml(xml: string): ParsedBoltArtifact; // bolt-artifact-parser.ts
export class IncrementalBoltArtifactParser {
  // incremental-bolt-parser.ts
  constructor(handlers: IncrementalBoltParserHandlers);
  pushChunk(text: string): Promise<void>;
  finish(): ParsedBoltArtifact;
}
export function escapeTextForCdata(text: string): string; // cdata.ts
export function serializeFilesAsBoltArtifactXml(input: {
  artifactId: string;
  title: string;
  files: { path: string; content: string }[];
}): string; // bolt-xml-serializer.ts
export function serializeRevisionSnapshotXml(input: SnapshotXmlInput): string; // snapshot-xml.ts
export function parseRevisionSnapshotXml(xml: string): ParsedRevisionSnapshot; // snapshot-xml.ts
export function parseEditsXml(xml: string): ParsedEditsResponse; // edits-xml-parser.ts
export function serializeTurnTranscriptXml(
  input: TurnTranscriptXmlInput
): string; // turn-transcript-xml.ts
export function getLanguageFromFilePath(filePath: string): string; // file-language.ts
```

Package: `name @repo/generated-artifact-xml`, `type module`,
`exports { ".": "./src/index.ts" }`, scripts `check-types`, dependency
`@repo/shared-types`, dev deps like `packages/durable-job-runtime/package.json`.

### G. Revisions — `packages/project-revisions` (new package; owners: storage/commit spec 03, edit engine spec 04)

`src/revision-types.ts` (implemented here):

```ts
import type { RevisionSource, TechStack } from '@repo/shared-types';
export type RevisionFile = { path: string; content: string };
export type RevisionManifestEntry = {
  path: string;
  sha256: string;
  bytes: number;
  language: string;
};
export type RevisionManifest = {
  schema: 'unlovable/manifest@1';
  projectId: string;
  revisionId: string;
  files: RevisionManifestEntry[];
};
export type CommitRevisionInput = {
  projectId: string;
  turnId: string;
  parentRevisionId: string | null;
  source: RevisionSource;
  techStack: TechStack;
  title: string;
  files: RevisionFile[];
};
export type CommittedRevision = {
  revisionId: string;
  revisionNumber: number;
  snapshotKey: string;
  manifestKey: string;
  patchKey: string | null;
  sha256: string;
  bytes: number;
  fileCount: number;
  changedPaths: string[];
  wasAlreadyCommitted: boolean;
};
export class RevisionConflictError extends Error {} // HEAD moved since parentRevisionId was read
// Thrown by spec 03; defined here so every caller can import them from @repo/project-revisions.
export class EmptyRevisionError extends Error {} // the change modifies no file
export class RevisionNotFoundError extends Error {} // revision id not in this project
export class RevisionIntegrityError extends Error {} // stored snapshot fails its sha256 check
export class InvalidRevisionFilePathError extends Error {} // absolute, '..' or empty path
export interface RevisionStore {
  commitRevision(input: CommitRevisionInput): Promise<CommittedRevision>;
  loadRevisionFiles(input: {
    projectId: string;
    revisionId: string;
  }): Promise<RevisionFile[]>;
  loadRevisionManifest(input: {
    projectId: string;
    revisionId: string;
  }): Promise<RevisionManifest>;
  loadRevisionPatch(input: {
    projectId: string;
    revisionId: string;
  }): Promise<string | null>;
  saveTurnTranscriptXml(input: {
    projectId: string;
    threadId: string;
    turnId: string;
    xml: string;
  }): Promise<string>;
}
export type EditMatchStrategy = 'exact' | 'whitespace' | 'fuzzy';
export type FileEditOutcome =
  | {
      path: string;
      status: 'applied';
      strategy: EditMatchStrategy | 'create' | 'rewrite' | 'delete';
    }
  | {
      path: string;
      status: 'failed';
      reason:
        | 'search_not_found'
        | 'search_ambiguous'
        | 'file_missing'
        | 'file_already_exists'
        | 'invalid_path';
      failedBlockIndex: number | null;
    };
export type ApplyFileEditsResult = {
  files: RevisionFile[];
  outcomes: FileEditOutcome[];
  changedPaths: string[];
};
```

Stubs created here, implemented by the named spec (signatures fixed):

```ts
// storage-backed-revision-store.ts (spec 03)
export function createRevisionStoreFromEnvironment(): RevisionStore; // stub returns a placeholder whose methods throw
// search-replace/apply-file-edits.ts (spec 04)
export function applyFileEditsToFiles(input: {
  baseFiles: RevisionFile[];
  edits: FileEdit[];
  fuzzyMinimumSimilarity: number;
}): ApplyFileEditsResult;
// unified-diff.ts (spec 04)
export function createUnifiedPatchBetweenFileSets(input: {
  baseFiles: RevisionFile[];
  nextFiles: RevisionFile[];
}): { patchText: string; changedPaths: string[] };
```

`src/revision-storage-config.ts` (implemented here):
`readRevisionStorageConfiguration(environment = process.env)` →
`{ driver: 's3' | 'local'; s3Bucket: string | null; s3Prefix: string; awsRegion: string; localDirectory: string }`.
Driver = `REVISION_STORAGE_DRIVER` if set, else `'s3'` when `S3_ARTIFACT_BUCKET`
or `AWS_S3_BUCKET` is set, else `'local'`. `localDirectory` =
`LOCAL_REVISION_STORAGE_DIR` or
`path.resolve(process.cwd(), '../../.data/revisions')`. `s3Prefix` =
`REVISION_S3_PREFIX` or `'projects'`.

`src/testing/in-memory-revision-store.ts` (implemented here):
`InMemoryRevisionStore implements RevisionStore` — keeps files per revision in a
`Map`; ids `rev_1`, `rev_2`… per instance; numbers increase per project;
`changedPaths` = paths whose content differs from the parent (added, removed or
changed), sorted; a second commit with the same `turnId` returns the first
result with `wasAlreadyCommitted: true`; `patchKey` null;
`failNextCommitWith(error)`; `headRevisionIdByProject: Map<string, string>`.
Exported from `@repo/project-revisions/testing`.

Package: `name @repo/project-revisions`; exports `"."` → `src/index.ts`,
`"./testing"` → `src/testing/index.ts`; dependencies
`@repo/generated-artifact-xml`, `@repo/service-integrations`, `@repo/database`,
`@repo/shared-types`, `@aws-sdk/client-s3` (`^3.1065.0`), `diff` (`8.0.4`),
`drizzle-orm` (`^0.45.2`), `zod` (`4.4.3`).

### H. Code generation app contracts

`apps/code-generation-worker/src/config/service-config.ts` (implemented here):
zod schema over `process.env`, returned as a camelCase object
`serviceConfiguration`, plus
`export function readServiceConfiguration(environment = process.env)` and
`export type ServiceConfiguration = ReturnType<typeof readServiceConfiguration>`.
A bad value throws at boot with the variable name.

| Env var                           | Default                    | Field                                             |
| --------------------------------- | -------------------------- | ------------------------------------------------- |
| `REDIS_URL`                       | `redis://localhost:6379`   | `redisUrl`                                        |
| `CODEGENERATION_ROLES`            | `codegen,preview,presence` | `roles: ('codegen' \| 'preview' \| 'presence')[]` |
| `CODEGEN_WORKER_CONCURRENCY`      | `4`                        | `codegenWorkerConcurrency`                        |
| `PREVIEW_WORKER_CONCURRENCY`      | `3`                        | `previewWorkerConcurrency`                        |
| `JOB_MAX_ATTEMPTS`                | `3`                        | `jobMaxAttempts`                                  |
| `JOB_LEASE_EXTEND_INTERVAL_MS`    | `30000`                    | `jobLeaseExtendIntervalMs`                        |
| `JOB_RECLAIM_IDLE_MS`             | `120000`                   | `jobReclaimIdleMs`                                |
| `JOB_BLOCK_TIMEOUT_MS`            | `5000`                     | `jobBlockTimeoutMs`                               |
| `OPENROUTER_API_KEY`              | — (optional)               | `openRouterApiKey`                                |
| `OPENROUTER_CODEGEN_MODEL`        | `moonshotai/kimi-k2.5`     | `codegenModel`                                    |
| `OPENROUTER_EDIT_MODEL`           | value of codegen model     | `editModel`                                       |
| `OPENROUTER_FALLBACK_MODEL`       | — (optional)               | `fallbackModel`                                   |
| `OPENROUTER_CODEGEN_TEMPERATURE`  | `0.2`                      | `codegenTemperature`                              |
| `LLM_IDLE_TIMEOUT_MS`             | `60000`                    | `llmIdleTimeoutMs`                                |
| `LLM_TOTAL_TIMEOUT_MS`            | `600000`                   | `llmTotalTimeoutMs`                               |
| `LLM_MAX_CONTINUATIONS`           | `2`                        | `llmMaxContinuations`                             |
| `EDIT_CONTEXT_MAX_CHARACTERS`     | `60000`                    | `editContextMaxCharacters`                        |
| `EDIT_FUZZY_MINIMUM_SIMILARITY`   | `0.9`                      | `editFuzzyMinimumSimilarity`                      |
| `EDIT_THREAD_HISTORY_TURNS`       | `6`                        | `editThreadHistoryTurns`                          |
| `PREVIEW_SANDBOX_IDLE_TIMEOUT_MS` | `300000`                   | `previewSandboxIdleTimeoutMs`                     |
| `PREVIEW_KEEPALIVE_INTERVAL_MS`   | `30000`                    | `previewKeepAliveIntervalMs`                      |
| `PREVIEW_PRESENCE_WINDOW_MS`      | `90000`                    | `previewPresenceWindowMs`                         |
| `PREVIEW_PAUSED_KILL_AFTER_MS`    | `86400000`                 | `previewPausedKillAfterMs`                        |
| `PREVIEW_LOCK_TTL_MS`             | `180000`                   | `previewLockTtlMs`                                |
| `PREVIEW_MAX_REPAIR_ATTEMPTS`     | `2`                        | `previewMaxRepairAttempts`                        |
| `PREVIEW_INSTALL_TIMEOUT_MS`      | `180000`                   | `previewInstallTimeoutMs`                         |
| `PREVIEW_PROBE_TIMEOUT_MS`        | `120000`                   | `previewProbeTimeoutMs`                           |
| `E2B_SECURE`                      | `true`                     | `e2bSecure: boolean`                              |

`apps/code-generation-worker/src/features/llm/llm-types.ts` (implemented here):

```ts
export type LlmChatMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};
export type LlmCallPurpose =
  | 'create'
  | 'edit'
  | 'repair'
  | 'edit_self_correct'
  | 'edit_file_rewrite';
export type LlmChatRequest = {
  purpose: LlmCallPurpose;
  promptVersion: string;
  model: string;
  fallbackModel: string | null;
  messages: LlmChatMessage[];
  temperature: number;
  maxOutputTokens: number | null;
  turnId: string | null;
  codeGenerationId: string | null;
  /** When the reply is cut off by the length limit, keep text up to the last copy of this tag and ask the model to continue. null = no continuation. */
  continuationBoundaryTag: string | null;
};
export type LlmFinishReason =
  | 'stop'
  | 'length'
  | 'content_filter'
  | 'error'
  | 'unknown';
export type LlmChatResult = {
  text: string;
  finishReason: LlmFinishReason;
  modelUsed: string;
  inputTokens: number | null;
  outputTokens: number | null;
  latencyMs: number;
  timeToFirstTokenMs: number | null;
  continuationCount: number;
};
export type LlmStreamHandlers = {
  onTextDelta?(delta: string, chunkIndex: number): Promise<void>;
};
export type LlmFailureReason =
  | 'idle_timeout'
  | 'total_timeout'
  | 'provider_error'
  | 'truncated'
  | 'empty_response'
  | 'content_filtered'
  | 'missing_api_key';
export class LlmCallFailedError extends Error {
  constructor(
    public readonly reason: LlmFailureReason,
    message: string
  ) {
    super(message);
    this.name = 'LlmCallFailedError';
  }
}
export interface LlmStreamClient {
  streamChatCompletion(
    request: LlmChatRequest,
    handlers?: LlmStreamHandlers
  ): Promise<LlmChatResult>;
}
```

Stub (spec 05): `features/llm/openrouter-llm-stream-client.ts` exports
`createOpenRouterLlmStreamClient(): LlmStreamClient` returning a placeholder
that throws.

`apps/code-generation-worker/src/features/preview/sandbox-gateway.ts`
(implemented here, interface only):

```ts
export type SandboxRuntimeState = 'running' | 'paused' | 'missing';
export type SandboxCommandResult = {
  exitCode: number;
  stdout: string;
  stderr: string;
};
export interface SandboxGateway {
  createSandbox(input: {
    templateAlias: string;
    metadata: Record<string, string>;
    timeoutMs: number;
  }): Promise<{ sandboxId: string }>;
  getSandboxState(sandboxId: string): Promise<SandboxRuntimeState>;
  connectToSandbox(sandboxId: string): Promise<'connected' | 'missing'>; // resumes a paused sandbox
  extendSandboxTimeout(
    sandboxId: string,
    timeoutMs: number
  ): Promise<'extended' | 'missing'>;
  pauseSandbox(sandboxId: string): Promise<'paused' | 'missing'>;
  killSandbox(sandboxId: string): Promise<'killed' | 'missing'>;
  writeFiles(
    sandboxId: string,
    files: { path: string; content: string }[]
  ): Promise<void>;
  deleteFiles(sandboxId: string, paths: string[]): Promise<void>;
  runCommand(
    sandboxId: string,
    input: {
      command: string;
      cwd: string;
      timeoutMs: number;
      envs?: Record<string, string>;
    }
  ): Promise<SandboxCommandResult>;
  startBackgroundCommand(
    sandboxId: string,
    input: {
      command: string;
      cwd: string;
      envs?: Record<string, string>;
      onStderr?(text: string): void;
    }
  ): Promise<void>;
  getPreviewHost(sandboxId: string, port: number): Promise<string>;
}
```

Stub (spec 08): `features/preview/e2b-sandbox-gateway.ts` exports
`createE2bSandboxGateway(): SandboxGateway` returning a placeholder that throws.

`apps/code-generation-worker/src/features/jobs/codegen-job-router.ts`
(implemented here):

```ts
export type CodegenJobProcessors = {
  processCreateJob(
    payload: CodegenCreateJobPayload,
    context: JobHandlerContext
  ): Promise<void>;
  processEditJob(
    payload: CodegenEditJobPayload,
    context: JobHandlerContext
  ): Promise<void>;
  processRepairJob(
    payload: CodegenRepairJobPayload,
    context: JobHandlerContext
  ): Promise<void>;
};
export function createCodegenJobRouter(
  processors: CodegenJobProcessors
): (
  envelope: JobEnvelope<CodegenJobPayload>,
  context: JobHandlerContext
) => Promise<void>;
// Unknown kind → throw new PermanentJobFailure(`Unknown codegen job kind "<kind>".`)
export const routeCodegenJobToProcessor = createCodegenJobRouter({
  processCreateJob,
  processEditJob,
  processRepairJob,
});
```

Processor stubs, each throwing `NotImplementedYetError`:
`features/codegen/create-job-processor.ts` → `processCreateJob` (spec 06);
`features/edits/edit-job-processor.ts` → `processEditJob` (spec 07);
`features/edits/repair-job-processor.ts` → `processRepairJob` (spec 07).

Loop entry points (stubs; signatures fixed):

| Function                                                                               | File                                                    | Owner | Stub behaviour                                                                                                               |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------- | ----- | ---------------------------------------------------------------------------------------------------------------------------- |
| `startCodegenJobConsumer(): Promise<void>` / `stopCodegenJobConsumer(): Promise<void>` | `features/codegen/codegen-job-consumer.ts`              | 06    | start calls legacy `startWorker()` from `features/codegen/worker.ts` (today's BLPOP loop incl. restore queue); stop resolves |
| `startPreviewJobConsumer()` / `stopPreviewJobConsumer()`                               | `features/preview/preview-job-consumer.ts`              | 08    | log `codegen.preview.consumer.not_implemented_yet`, resolve                                                                  |
| `startPreviewKeepAliveLoop()` / `stopPreviewKeepAliveLoop()`                           | `features/preview-presence/preview-keepalive-loop.ts`   | 09    | log `codegen.preview.keepalive.not_implemented_yet`, resolve                                                                 |
| `startSandboxControlServer()`                                                          | `features/codegen/sandbox-control-server.ts` (existing) | 09    | unchanged                                                                                                                    |

`apps/code-generation-worker/src/features/events/worker-event-publisher.ts`
(implemented here):

```ts
export function createWorkerEventPublisher(writer: JobEventStreamWriter): {
  publishProjectEventSafely(event: ProjectStreamEvent): Promise<void>; // stream:events:project:{id} + project:events
  publishLegacyCodegenEventSafely(
    event: CodeGenerationStreamEvent
  ): Promise<void>; // stream:events:codegen:{id} + codegen:events
};
export const workerEventPublisher = createWorkerEventPublisher(
  createJobEventStreamWriter(serviceConfiguration.redisUrl)
);
```

"Safely" = catch every error, log `codegen.events.publish.failed` with
`{ eventType, projectId | codeGenerationId, error }`, never rethrow.

`apps/code-generation-worker/src/features/turns/turn-repository.ts` (implemented
here, Postgres) — shared by specs 06, 07, 08:

```ts
export type TurnRecord = typeof turn.$inferSelect;
export type ProjectRecord = typeof project.$inferSelect;
export interface TurnRepository {
  findTurnById(turnId: string): Promise<TurnRecord | null>;
  findProjectById(projectId: string): Promise<ProjectRecord | null>;
  markTurnAsRunningIfStillQueued(
    turnId: string
  ): Promise<'started' | 'already_running' | 'already_finished' | 'missing'>;
  markTurnAsCompleted(input: {
    turnId: string;
    resultRevisionId: string | null;
    assistantSummary: string | null;
    turnXmlKey: string | null;
  }): Promise<boolean>; // only from 'running'
  markTurnAsFailed(input: {
    turnId: string;
    reason: TurnFailureReason;
    message: string;
  }): Promise<boolean>; // only from 'queued' | 'running'
  listRecentTurnsForThread(input: {
    threadId: string;
    limit: number;
  }): Promise<TurnRecord[]>; // newest first
  createRepairTurn(input: {
    projectId: string;
    threadId: string;
    userId: string;
    parentTurnId: string;
    baseRevisionId: string;
    repairAttempt: number;
    errorText: string;
  }): Promise<TurnRecord | null>; // null when another turn is active (unique index)
}
export class PostgresTurnRepository implements TurnRepository {
  constructor(database = db);
}
export const turnRepository: TurnRepository = new PostgresTurnRepository();
```

Status writes use `UPDATE … WHERE id = $1 AND status IN (…) RETURNING id`;
`true` means a row moved. `createRepairTurn` sets `kind 'repair'`,
`status 'queued'`, `jobId = randomUUID()`,
`userMessage = 'Automatic repair: the preview failed to start.'` and catches
Postgres error code `23505` (unique violation) → `null`.

Fakes in `apps/code-generation-worker/src/testing/` (implemented here):
`FakeLlmStreamClient` (queue of scripted results or errors; streams scripted
text in fixed-size deltas through `onTextDelta`; records requests),
`InMemorySandboxGateway` (sandboxes `Map` with state and files;
`scriptCommandResult(matchSubstring, result)`; `markSandboxMissing(id)`;
`pausedSandboxIds`; records `startedBackgroundCommands`),
`InMemoryTurnRepository` (same semantics as Postgres, incl. one-active-turn
rule).

`apps/code-generation-worker/src/index.ts` (rewritten here):

```ts
assertRequiredSecretsArePresent('codegeneration');
startSandboxControlServer();
if (serviceConfiguration.roles.includes('codegen'))
  void startCodegenJobConsumer();
if (serviceConfiguration.roles.includes('preview'))
  void startPreviewJobConsumer();
if (serviceConfiguration.roles.includes('presence'))
  void startPreviewKeepAliveLoop();
// On SIGTERM / SIGINT: await stopCodegenJobConsumer(), stopPreviewJobConsumer(), stopPreviewKeepAliveLoop(), then process.exit(0).
```

### I. Backend contracts

`apps/backend/src/config/env.ts` gains (validated with a small zod 3 schema in
the same file; bad numbers fail at boot): `previewHeartbeatIntervalMs`
(`PREVIEW_HEARTBEAT_INTERVAL_MS`, default `30000`), `previewPresenceWindowMs`
(`PREVIEW_PRESENCE_WINDOW_MS`, `90000`), `maxActiveGenerationsPerUser`
(`MAX_ACTIVE_GENERATIONS_PER_USER`, `2`). Existing fields unchanged.

`apps/backend/src/errors/api-error.ts` gains:

```ts
export class TooManyRequestsError extends ApiError {
  constructor(
    message = 'Too many requests. Please wait a moment and try again.',
    public readonly retryAfterSeconds = 60
  ) {
    super(message, 429);
  }
}
export class NotImplementedError extends ApiError {
  constructor(message = 'This endpoint is not implemented yet.') {
    super(message, 501);
  }
}
```

`apps/backend/src/http/error-handler.ts` (new): the current `errorHandler` and
`notFoundHandler` from `server.ts:23-73`, plus: `TooManyRequestsError` sets
header `Retry-After: <retryAfterSeconds>` then answers 429. `server.ts` imports
them and also exports `createApp()` for tests.

`apps/backend/src/utils/require-session-user.ts` (new):

```ts
export async function requireSessionUserId(
  request: Request,
  readSession = getAuthSession
): Promise<string>; // UnauthorizedError when no user
```

`apps/backend/src/shared/projects/project-ownership.repository.ts` (new):

```ts
export async function findProjectOwnedByUser(
  input: { userId: string; projectId: string },
  database = db
): Promise<ProjectRecord | null>;
export async function requireProjectOwnedByUser(
  input: { userId: string; projectId: string },
  database = db
): Promise<ProjectRecord>; // NotFoundError('Project not found.')
```

`apps/backend/src/shared/queues/backend-job-queues.ts` (new):

```ts
export const planJobQueue: JobQueueProducer<PlanGenerateJobPayload> = new RedisStreamJobQueue({ redisUrl: env.redisUrl, streamKey: PLAN_JOBS_STREAM, defaultDeduplicateForSeconds: JOB_DEDUPLICATE_SECONDS });
export const codegenJobQueue: JobQueueProducer<CodegenJobPayload> = …CODEGEN_JOBS_STREAM…;
export const previewJobQueue: JobQueueProducer<PreviewJobPayload> = …PREVIEW_JOBS_STREAM, PREVIEW_ENSURE_DEDUPLICATE_SECONDS…;
```

`apps/backend/src/shared/events/backend-event-publisher.ts` (new):
`createBackendEventPublisher(writer)` →
`{ publishProjectEventSafely, publishLegacyCodegenEventSafely }` with the same
"safely" rule as § H; `backendEventPublisher` instance.

`apps/backend/src/shared/sse/resumable-sse-stream.ts` (stub, spec 10):

```ts
export type ResumableSseStreamOptions<TEvent> = {
  request: Request;
  response: Response;
  streamKey: string;
  pubSubChannel: string;
  lastEventId: string | null; // from Last-Event-ID header or ?lastEventId=
  eventsToSendWhenStreamIsEmpty: TEvent[]; // legacy rows written before streams existed
  logContext: Record<string, string>;
};
export async function streamResumableEventsToResponse<
  TEvent extends { type: string },
>(options: ResumableSseStreamOptions<TEvent>): Promise<void>;
```

`apps/backend/src/modules/limits/` (stubs, spec 14):

```ts
// middleware/rate-limit.middleware.ts
export type RateLimitRuleName =
  | 'plans.create'
  | 'plans.approve'
  | 'turns.create'
  | 'revisions.revert'
  | 'preview.ensure'
  | 'preview.heartbeat'
  | 'codegen.restore';
export function rateLimitRequests(ruleName: RateLimitRuleName): RequestHandler; // stub: (_req, _res, next) => next()
// services/user-generation-quota.service.ts
export async function assertUserCanStartAnotherGeneration(
  userId: string
): Promise<void>; // stub: resolves
```

`apps/backend/src/modules/projects/validators/projects.schema.ts` (new, zod 3,
implemented here):

```ts
ProjectIdParamsSchema = z.object({
  projectId: z
    .string()
    .uuid('Invalid project ID format. Must be a valid UUID.'),
});
ProjectRevisionParamsSchema = ProjectIdParamsSchema.extend({
  revisionId: z
    .string()
    .uuid('Invalid revision ID format. Must be a valid UUID.'),
});
CreateTurnBodySchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty.')
    .max(4000, 'Message must be 4000 characters or fewer.'),
  threadId: z.string().uuid().optional(),
});
ListTurnsQuerySchema = z.object({
  threadId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  before: z.string().datetime().optional(),
});
ListRevisionsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
});
ProjectEventsQuerySchema = z.object({
  lastEventId: z
    .string()
    .regex(/^\d+-\d+$/)
    .optional(),
});
```

`apps/backend/src/modules/projects/routes/projects.routes.ts` (new, implemented
here) — `projectsRouter`, registered in `server.ts` after `plansRouter`:

| Method + path                                                | Middleware (in order)                             | Controller                              | File (owner)                         |
| ------------------------------------------------------------ | ------------------------------------------------- | --------------------------------------- | ------------------------------------ |
| `GET /api/projects`                                          | —                                                 | `listProjectsController`                | `project-read.controller.ts` (10)    |
| `GET /api/projects/:projectId`                               | params                                            | `getProjectController`                  | `project-read.controller.ts` (10)    |
| `GET /api/projects/:projectId/turns`                         | params, query                                     | `listProjectTurnsController`            | `project-read.controller.ts` (10)    |
| `GET /api/projects/:projectId/revisions`                     | params, query                                     | `listProjectRevisionsController`        | `project-read.controller.ts` (10)    |
| `GET /api/projects/:projectId/revisions/:revisionId`         | params                                            | `getProjectRevisionController`          | `project-read.controller.ts` (10)    |
| `GET /api/projects/:projectId/revisions/:revisionId/diff`    | params                                            | `getProjectRevisionDiffController`      | `project-read.controller.ts` (10)    |
| `GET /api/projects/:projectId/events`                        | params, query                                     | `streamProjectEventsController`         | `project-events.controller.ts` (10)  |
| `POST /api/projects/:projectId/turns`                        | `rateLimitRequests('turns.create')`, params, body | `createProjectTurnController`           | `project-turns.controller.ts` (11)   |
| `POST /api/projects/:projectId/revisions/:revisionId/revert` | `rateLimitRequests('revisions.revert')`, params   | `revertProjectToRevisionController`     | `project-turns.controller.ts` (11)   |
| `GET /api/projects/:projectId/preview`                       | params                                            | `getProjectPreviewController`           | `project-preview.controller.ts` (12) |
| `POST /api/projects/:projectId/preview`                      | `rateLimitRequests('preview.ensure')`, params     | `ensureProjectPreviewController`        | `project-preview.controller.ts` (12) |
| `POST /api/projects/:projectId/preview/heartbeat`            | `rateLimitRequests('preview.heartbeat')`, params  | `sendProjectPreviewHeartbeatController` | `project-preview.controller.ts` (12) |
| `POST /api/projects/:projectId/preview/stop`                 | params                                            | `stopProjectPreviewController`          | `project-preview.controller.ts` (12) |

Each controller stub:
`throw new NotImplementedError('<METHOD path> is not implemented yet. It is built by spec NN of feature 001-architecture-revamp.')`.
Success responses (for the owning specs) use `ResponseWriter.success` (200) or
`ResponseWriter.accepted` (202) with the `…ResponseData` types of § B.

### J. API client — `packages/backend-api-client/src/index.ts` (methods added to `BackendApiClient`)

`listProjects()`, `getProject(projectId)`,
`listProjectTurns(projectId, query?: { threadId?: string; limit?: number; before?: string })`,
`createProjectTurn(projectId, body: CreateTurnRequestBody)`,
`listProjectRevisions(projectId, query?: { limit?: number })`,
`getProjectRevision(projectId, revisionId)`,
`getProjectRevisionDiff(projectId, revisionId)`,
`revertProjectToRevision(projectId, revisionId)`,
`getProjectPreview(projectId)`, `ensureProjectPreview(projectId)`,
`sendProjectPreviewHeartbeat(projectId)`, `stopProjectPreview(projectId)` — each
returns `ApiResponse<…ResponseData>` from § B, path-encodes ids, and uses
`getRequestConfig()` like the existing methods. New types re-exported from the
client.

### K. Dependencies added by this spec (and only here)

| package.json                                                      | Adds                                                                                          |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `packages/generated-artifact-xml` (new)                           | `@repo/shared-types`                                                                          |
| `packages/project-revisions` (new)                                | see § G                                                                                       |
| `packages/service-integrations`                                   | `zod: 4.4.3`; export `"./env": "./src/env/required-secrets.ts"`                               |
| `packages/durable-job-runtime`                                    | export `"./testing"`; dependency `@repo/shared-types`                                         |
| `apps/code-generation-worker`                                     | `@repo/generated-artifact-xml`, `@repo/project-revisions`, `@repo/shared-types`, `zod: 4.4.3` |
| `apps/backend`                                                    | `@repo/generated-artifact-xml`, `@repo/project-revisions`, `@repo/durable-job-runtime`        |
| `apps/plan-generation-worker`                                     | (none new)                                                                                    |
| `apps/code-generation-events-gateway`, `apps/plan-events-gateway` | `@repo/database`, `drizzle-orm: ^0.45.2`                                                      |

Then `bun install` once; commit the updated `bun.lock`.

### L. Secrets seam (behaviour unchanged here; spec 14 hardens it)

- `packages/service-integrations/src/plans/stream-token-secrets.ts` (new):
  `getPlanStreamTokenSecret(override?: string): string` and
  `getCodegenStreamTokenSecret(override?: string): string`, moved verbatim from
  `packages/service-integrations/src/plans/index.ts:66-83`; `index.ts` imports
  them.
- `packages/service-integrations/src/env/required-secrets.ts` (new stub):
  `export function assertRequiredSecretsArePresent(serviceName: string): void {}`
  with a header comment naming spec 14.
- Called first thing in each entrypoint with these exact service names:
  `apps/backend/src/index.ts` → `'backend'`,
  `apps/code-generation-worker/src/index.ts` → `'codegeneration'`,
  `apps/plan-generation-worker/src/index.ts` → `'plangeneration'`,
  `apps/code-generation-events-gateway/src/index.ts` → `'codegen-orchestrator'`,
  `apps/plan-events-gateway/src/index.ts` → `'plan-orchestrator'`.

## Changes

Build order. (new) = new file.

1. `.gitignore` — add `.data/` (local revision storage).
2. `packages/database/drizzle/0008_snapshot_catchup.sql`,
   `meta/0008_snapshot.json`, `meta/_journal.json` — generated per § A step 1–2.
3. `packages/database/src/baseline-migrations.ts` — baseline branch for
   `0008_snapshot_catchup` (§ A step 4), modelled on the `0007` branch at
   `:6-18`.
4. `packages/database/src/schema/projects.ts` (new) — § A.
5. `packages/database/src/schema/auth.ts` — new columns and indexes, § A.
6. `packages/database/src/schema.ts` — re-export projects.
7. `packages/database/drizzle/0009_projects_and_revisions.sql`,
   `meta/0009_snapshot.json`, `meta/_journal.json` — generated per § A step 3.
8. `packages/database/src/schema/projects.test.ts` (new),
   `packages/database/src/migrations.integration.test.ts` (new).
9. `.claude/rules/data.md` — add: "Exception: `0008_snapshot_catchup.sql` was
   made idempotent by hand to repair missing snapshots; no other generated file
   is edited."
10. `packages/shared-types/src/not-implemented-yet-error.ts` (new),
    `packages/shared-types/src/projects.ts` (new),
    `packages/shared-types/src/index.ts` — § B;
    `packages/shared-types/src/projects.test.ts` (new).
11. `packages/service-integrations/src/constants/queues.ts`,
    `packages/service-integrations/src/constants/timeouts.ts` — § C;
    `packages/service-integrations/src/constants/queues.test.ts` (new).
12. `packages/service-integrations/src/plans/job-schemas.ts` (new),
    `packages/service-integrations/src/plans/job-schemas.test.ts` (new),
    `packages/service-integrations/src/plans/stream-token-secrets.ts` (new),
    `packages/service-integrations/src/plans/stream-token-secrets.test.ts`
    (new), `packages/service-integrations/src/plans/index.ts` (import secrets,
    export job schemas),
    `packages/service-integrations/src/env/required-secrets.ts` (new),
    `packages/service-integrations/package.json`.
13. `packages/durable-job-runtime/src/job-queue-types.ts` (new), stubs
    `redis-command-client.ts`, `redis-stream-job-queue.ts`,
    `redis-stream-job-consumer.ts`, `job-event-stream.ts`, `redis-lock.ts`
    (new),
    `src/testing/{in-memory-job-queue-producer,in-memory-job-event-stream,fake-clock,in-memory-redis-lock-provider,index}.ts`
    (new) with `*.test.ts`, `src/index.ts` (re-exports), `package.json`.
14. `packages/generated-artifact-xml/` (new package): `package.json`,
    `tsconfig.json` (copy of `packages/durable-job-runtime/tsconfig.json`),
    `src/artifact-xml-types.ts`, `src/index.ts`, stub files named in § F,
    `src/index.test.ts`.
15. `packages/project-revisions/` (new package): `package.json`,
    `tsconfig.json`, `src/revision-types.ts`, `src/revision-storage-config.ts`,
    stubs of § G, `src/testing/in-memory-revision-store.ts`,
    `src/testing/index.ts`, `src/index.ts`, tests
    `src/revision-storage-config.test.ts`,
    `src/testing/in-memory-revision-store.test.ts`,
    `src/declared-dependencies.test.ts`.
16. `apps/code-generation-worker/src/config/service-config.ts` (new) +
    `service-config.test.ts`.
17. `apps/code-generation-worker/src/features/llm/llm-types.ts` (new),
    `features/llm/openrouter-llm-stream-client.ts` (new stub).
18. `apps/code-generation-worker/src/features/preview/sandbox-gateway.ts` (new),
    `features/preview/e2b-sandbox-gateway.ts` (new stub),
    `features/preview/preview-job-consumer.ts` (new stub).
19. `apps/code-generation-worker/src/features/preview-presence/preview-keepalive-loop.ts`
    (new stub).
20. `apps/code-generation-worker/src/features/code-generation/create-job-processor.ts`
    (new stub), `features/codegen/codegen-job-consumer.ts` (new stub delegating
    to legacy `startWorker`).
21. `apps/code-generation-worker/src/features/edits/edit-job-processor.ts`,
    `features/edits/repair-job-processor.ts` (new stubs).
22. `apps/code-generation-worker/src/features/jobs/codegen-job-router.ts`
    (new) + `codegen-job-router.test.ts`.
23. `apps/code-generation-worker/src/features/events/worker-event-publisher.ts`
    (new) + test.
24. `apps/code-generation-worker/src/features/turns/turn-repository.ts` (new) +
    `turn-repository.integration.test.ts`.
25. `apps/code-generation-worker/src/testing/{fake-llm-stream-client,in-memory-sandbox-gateway,in-memory-turn-repository}.ts`
    (new) + tests;
    `apps/code-generation-worker/src/features/entry-point-stubs.test.ts` (new);
    `apps/code-generation-worker/src/declared-dependencies.test.ts` (new).
26. `apps/code-generation-worker/src/index.ts` — § H wiring;
    `apps/code-generation-worker/package.json` — § K.
27. `apps/plan-generation-worker/src/features/plans/worker/plan-job-consumer.ts`
    (new stub: `startPlanJobConsumer()` calls legacy `startWorker()`,
    `stopPlanJobConsumer()` resolves; owner spec 15),
    `apps/plan-generation-worker/src/index.ts` — secrets call +
    `startPlanJobConsumer()` + SIGTERM handler; remove the side-effect import
    `import './features/plans/worker'` (today `worker/index.ts:9` starts the
    BLPOP loop on import, which would run the legacy loop twice); and
    `apps/plan-generation-worker/src/features/plans/worker/index.ts` — drop the
    `void startWorker()` side effect, keep the re-export.
28. `apps/code-generation-events-gateway/src/index.ts`,
    `apps/plan-events-gateway/src/index.ts` — secrets call at top;
    `package.json` deps (§ K).
29. `apps/backend/src/errors/api-error.ts`,
    `apps/backend/src/http/error-handler.ts` (new) + `error-handler.test.ts`,
    `apps/backend/src/server.ts` (import handlers, export `createApp`, register
    `projectsRouter`), `apps/backend/src/index.ts` (secrets call).
30. `apps/backend/src/config/env.ts` — § I values with zod; `env.test.ts` (new).
31. `apps/backend/src/utils/require-session-user.ts` (new) + test.
32. `apps/backend/src/shared/projects/project-ownership.repository.ts` (new) +
    integration test; `shared/queues/backend-job-queues.ts` (new);
    `shared/events/backend-event-publisher.ts` (new) + test;
    `shared/sse/resumable-sse-stream.ts` (new stub).
33. `apps/backend/src/modules/limits/middleware/rate-limit.middleware.ts`,
    `modules/limits/services/user-generation-quota.service.ts` (new stubs).
34. `apps/backend/src/modules/projects/validators/projects.schema.ts`,
    `routes/projects.routes.ts`, controller stubs `project-read.controller.ts`,
    `project-events.controller.ts`, `project-turns.controller.ts`,
    `project-preview.controller.ts` (new); `routes/projects.routes.test.ts`
    (new).
35. `apps/backend/package.json` — § K.
36. `packages/backend-api-client/src/index.ts` — § J;
    `packages/backend-api-client/src/index.test.ts` (new).
37. `bun.lock` — `bun install`.
38. `apps/docker/env/.env.Backend.example`, `.env.CodeGeneration.example`,
    `.env.PlanGeneration.example` — every new variable with its default and a
    one-line comment; `turbo.json` `globalEnv` — same names.
39. `.claude/CLAUDE.md` — Map: add `packages/generated-artifact-xml`,
    `packages/project-revisions`, the Preview Manager feature, Redis Streams
    names; Reference examples: durable consumer
    `features/codegen/codegen-job-consumer.ts`, revision store; Shared code:
    `RedisStreamJobQueue`, `JobEventStreamWriter`, `RevisionStore`, fakes under
    `*/testing`; Known risks: mark BLPOP loss / LLM timeout / non-idempotent
    restore as "being fixed by feature 001". Keep the file under its current
    length budget by replacing, not appending, outdated lines.
40. `docs/learn/00-foundation-and-contracts.md` (new) — learning note per
    `coding-style.md` § 10: what a contract is, why stubs, how to read
    `workflow.md` ownership, the new data model drawn as boxes.

## Edge cases

- **E1** Database already at `0007` (the normal production case) → `0008`
  statements are no-ops; `0009` creates only new objects (R3).
- **E2** Fresh database → `0000`–`0007` create the old schema, `0008` is a
  no-op, `0009` adds new objects (R3).
- **E3** Payload missing `turnId` → `InvalidJobPayloadError` with message
  containing `"turnId"` (R6).
- **E4** Payload with an extra unknown key (e.g. `generatedPlan.components`) →
  returned unchanged, key kept (R6).
- **E5** Unknown `kind` reaches the router → `PermanentJobFailure`, never
  retried (R9).
- **E6** Event publish fails (Redis down) → logged once, caller continues (R9,
  R13).
- **E7** `CODEGENERATION_ROLES=codegen,banana` → boot error listing the allowed
  roles (R9).
- **E8** `CODEGEN_WORKER_CONCURRENCY=abc` → boot error naming the variable (R9).
- **E9** Request to `/api/projects/not-a-uuid` → 400 before any controller runs
  (R11).
- **E10** Another user's project id → 404 "Project not found." (R13).
- **E11** No session cookie → 401 (R13).
- **E12** Tokens issued before this change still verify after it (R14).
- **E13** Two active turns for one project inserted → second insert fails with
  unique violation `23505` (R1).
- **E14** Two active preview sessions for one project → second insert fails
  `23505`; a `stopped` session does not block a new one (R1).
- **E15** Only spec 00 merged, a user approves a plan → legacy flow still works
  end to end because consumer stubs run the legacy workers (R10).

## Test plan

TDD order: schema and contracts → fakes → app wiring → HTTP.

- **TP01** (R1) The project schema module declares the six tables with the
  expected column names → table/column names match § A ·
  `packages/database/src/schema/projects.test.ts`
- **TP02** (R1, E13) The turn table has a partial unique index on project id
  limited to queued/running → index config lists
  `turn_one_active_per_project_idx` with a where clause ·
  `packages/database/src/schema/projects.test.ts`
- **TP03** (R1, E14) The preview_session table has the one-active-per-project
  partial unique index → index config present ·
  `packages/database/src/schema/projects.test.ts`
- **TP04** (R2) The code_generation table exposes nullable `project_id` and
  `turn_id` and the three new indexes → table config matches ·
  `packages/database/src/schema/projects.test.ts`
- **TP05** (R3, E1, E2) Migrations apply on a fresh database and again on a
  database migrated to 0007 → both runs succeed (skips when Postgres is
  unreachable) · `packages/database/src/migrations.integration.test.ts`
- **TP06** (R1, E13, E14) Inserting a second active turn or second active
  preview session for one project fails with 23505, a stopped session does not
  block (skips without Postgres) ·
  `packages/database/src/migrations.integration.test.ts`
- **TP07** (R4) The status/kind/reason constant lists match the database enums
  value for value → arrays equal · `packages/shared-types/src/projects.test.ts`
- **TP08** (R5) Key builders produce the documented keys for sample ids → exact
  strings · `packages/service-integrations/src/constants/queues.test.ts`
- **TP09** (R6, E4) A valid create-job payload with an extra
  `generatedPlan.components` key parses and keeps the key → same object returned
  · `packages/service-integrations/src/plans/job-schemas.test.ts`
- **TP10** (R6, E3) A codegen payload without `turnId` is rejected →
  `InvalidJobPayloadError` mentioning `turnId` ·
  `packages/service-integrations/src/plans/job-schemas.test.ts`
- **TP11** (R6) Preview payloads with an unknown `reason` and plan payloads with
  an unknown `techStack` are rejected → `InvalidJobPayloadError` ·
  `packages/service-integrations/src/plans/job-schemas.test.ts`
- **TP12** (R7) The in-memory queue producer reports the second enqueue of the
  same job id as a duplicate → status `duplicate` ·
  `packages/durable-job-runtime/src/testing/in-memory-job-queue-producer.test.ts`
- **TP13** (R7) The in-memory event stream returns only events after a given id
  and delivers published messages with `streamId` and `streamKey` → observable
  events match ·
  `packages/durable-job-runtime/src/testing/in-memory-job-event-stream.test.ts`
- **TP14** (R7) The in-memory lock refuses a second holder until the TTL passes
  on the fake clock, and release by a different token does nothing → acquire
  results match ·
  `packages/durable-job-runtime/src/testing/in-memory-redis-lock-provider.test.ts`
- **TP15** (R7) Calling a method on the not-yet-built Redis queue says it is
  built by spec 01 → `NotImplementedYetError` with `ownerSpec` `spec 01` ·
  `packages/durable-job-runtime/src/redis-stream-job-queue.test.ts` (spec 01
  owns this file and replaces the assertion when it implements the class)
- **TP16** (R8) Calling `parseBoltArtifactXml` before spec 02 lands names spec
  02 → `NotImplementedYetError` ·
  `packages/generated-artifact-xml/src/index.test.ts`
- **TP17** (R8) The in-memory revision store commits a revision, reports changed
  paths against the parent, and returns the first result for a repeated turn id
  → `wasAlreadyCommitted` true, same id ·
  `packages/project-revisions/src/testing/in-memory-revision-store.test.ts`
- **TP18** (R8) Revision storage driver resolves to `local` without a bucket and
  `s3` with one → configuration values match ·
  `packages/project-revisions/src/revision-storage-config.test.ts`
- **TP19** (R16) Every dependency a wave-1 spec needs resolves from the
  revisions package → dynamic imports succeed ·
  `packages/project-revisions/src/declared-dependencies.test.ts`
- **TP20** (R16) Every dependency a wave-1 spec needs resolves from the
  codeGeneration app → dynamic imports succeed ·
  `apps/code-generation-worker/src/declared-dependencies.test.ts`
- **TP21** (R9, E7, E8) Service configuration uses defaults, parses overrides,
  and rejects an unknown role or a non-numeric concurrency naming the variable →
  values / error messages match ·
  `apps/code-generation-worker/src/config/service-config.test.ts`
- **TP22** (R17) Every variable in the codeGeneration configuration schema
  appears in `.env.CodeGeneration.example` and in `turbo.json` → no missing
  names · `apps/code-generation-worker/src/config/service-config.test.ts`
- **TP23** (R9, E5) The router sends each kind to its processor and rejects an
  unknown kind as permanent → processor received payload / `PermanentJobFailure`
  · `apps/code-generation-worker/src/features/jobs/codegen-job-router.test.ts`
- **TP24** (R9, E6) The worker event publisher writes project events to the
  project stream and legacy events to the codegen stream, and swallows a failing
  append → stream contents / no throw ·
  `apps/code-generation-worker/src/features/events/worker-event-publisher.test.ts`
- **TP25** (R9) The in-memory turn repository moves queued→running once, refuses
  completing a turn that is not running, and returns null for a repair turn
  while another turn is active → return values match ·
  `apps/code-generation-worker/src/testing/in-memory-turn-repository.test.ts`
- **TP26** (R9) The Postgres turn repository behaves like the in-memory one on
  the same scenarios (skips without Postgres) → same return values ·
  `apps/code-generation-worker/src/features/turns/turn-repository.integration.test.ts`
- **TP27** (R9) The in-memory sandbox gateway resumes a paused sandbox on
  connect, reports missing sandboxes, and returns scripted command results →
  states and results match ·
  `apps/code-generation-worker/src/testing/in-memory-sandbox-gateway.test.ts`
- **TP28** (R10) The preview consumer and keep-alive stubs resolve without
  throwing → promises resolve ·
  `apps/code-generation-worker/src/features/entry-point-stubs.test.ts`
- **TP29** (R11, E9) A request with a malformed project id is answered 400 and a
  valid one reaches the stub and is answered 501 naming its spec → status codes
  and message ·
  `apps/backend/src/modules/projects/routes/projects.routes.test.ts`
- **TP30** (R11) Every route in the table is registered with its method and path
  → each answers 501 (not 404) ·
  `apps/backend/src/modules/projects/routes/projects.routes.test.ts`
- **TP31** (R12) `TooManyRequestsError` becomes 429 with `Retry-After`,
  `NotImplementedError` becomes 501 → status and header ·
  `apps/backend/src/http/error-handler.test.ts`
- **TP32** (R13, E11) A request without a session user is rejected →
  `UnauthorizedError` · `apps/backend/src/utils/require-session-user.test.ts`
- **TP33** (R13, E10) Looking up another user's project answers not found (skips
  without Postgres) → `NotFoundError` ·
  `apps/backend/src/shared/projects/project-ownership.repository.integration.test.ts`
- **TP34** (R13, E6) The backend event publisher appends to the right stream
  keys and swallows failures → stream contents / no throw ·
  `apps/backend/src/shared/events/backend-event-publisher.test.ts`
- **TP35** (R17) Backend env reads defaults and rejects a non-numeric heartbeat
  interval; every new variable appears in `.env.Backend.example` → values /
  error / names · `apps/backend/src/config/env.test.ts`
- **TP36** (R14, E12) A codegen stream token signed with
  `CODEGEN_STREAM_TOKEN_SECRET` before the move still verifies after it, and the
  fallback order is unchanged → verify succeeds, secrets equal ·
  `packages/service-integrations/src/plans/stream-token-secrets.test.ts`
- **TP37** (R15) Each new api-client method calls the documented method and path
  with encoded ids against a local test server → recorded method/path and
  returned data · `packages/backend-api-client/src/index.test.ts`

## Out of scope

- Any real behaviour behind the stubs — specs 01–17.
- Deleting legacy files (`worker.ts`, `jobs.ts`, `sandbox-preview-runner.ts`,
  `QueueRouter`, `s3-artifact-storage.ts`) — spec 99.
- Converting existing `prompt_plan.status` / `code_generation.status` text
  columns to enums — later, separate change (data rule: additive first).
- Backfilling projects for old generations — spec 13 does it lazily.
- Design engine, MCP fan-out, web crawling, embeddings — later features; only
  the seams in D13.

## Open questions

- **Q1** Is editing `0008_snapshot_catchup.sql` acceptable, or should the team
  regenerate snapshots from a live database instead? — default: edit `0008` with
  guards and amend the data rule — blocks: R3.
- **Q2** Should `CODEGENERATION_ROLES` default include `presence` on every
  replica, or should exactly one replica run the keep-alive loop? — default: all
  roles on every replica (the loop is idempotent: extending a timeout twice is
  harmless) — blocks: nothing.

## Verification

```
bun install --frozen-lockfile
bun test packages/database packages/shared-types packages/service-integrations packages/durable-job-runtime packages/generated-artifact-xml packages/project-revisions packages/backend-api-client apps/code-generation-worker apps/backend
bunx turbo run check-types --filter='!mobile'
docker compose up -d postgres redis && bun run --cwd packages/database db:migrate && bun test packages/database apps/code-generation-worker apps/backend
bunx turbo run lint --filter='!mobile' && bun run format:check && bunx turbo run check-types --filter='!mobile' && bun test && bunx turbo run build --filter='!mobile'
bash .claude/scripts/repo-checks.sh .claude/worktrees/001-architecture-revamp-00 <base-sha>
```

Manual smoke (proves R10): `bun run dev:local`, submit a prompt in build mode,
see the preview load as before.

## How to write the code (beginner-friendly rules for this spec)

Follow `../coding-style.md`. For this spec in particular:

- Stubs are three lines: a header comment saying which spec builds it, the exact
  signature, and `throw new NotImplementedYetError('functionName', 'spec NN')`.
  Do not add half-implementations.
- Fakes are the simplest data structures that work (`Map`, arrays). A fake must
  be easy to read in one screen, because every wave-1 spec's tests read through
  it.
- Keep the long, explicit names from the Contracts section exactly; other specs
  depend on them.
- `turn-repository.ts`: one function per query, each with a one-line comment
  saying which status change it allows.

## Learning note

Write `docs/learn/00-foundation-and-contracts.md`: what "contract-first" means
(agree on shapes, then build in parallel), the Project → Thread → Turn →
Revision boxes, what a stub and a fake are, and how to read the ownership table.
