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

export const turnKindEnum = pgEnum('turn_kind', ['create', 'edit', 'repair', 'revert']);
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
export const revisionSourceEnum = pgEnum('revision_source', ['create', 'edit', 'repair', 'revert']);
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
export const llmCallStatusEnum = pgEnum('llm_call_status', ['succeeded', 'failed']);

const createdAt = () => timestamp('created_at', { withTimezone: true }).defaultNow().notNull();
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).defaultNow().notNull();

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
  (table) => [index('project_user_updated_idx').on(table.userId, table.updatedAt.desc())]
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
  (table) => [index('thread_project_created_idx').on(table.projectId, table.createdAt)]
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
    codeGenerationId: text('code_generation_id').references(() => codeGeneration.id, {
      onDelete: 'set null',
    }),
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
    buildStatus: revisionBuildStatusEnum('build_status').default('unknown').notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex('revision_project_number_idx').on(table.projectId, table.number),
    index('revision_project_created_idx').on(table.projectId, table.createdAt.desc()),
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
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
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
    index('preview_session_status_heartbeat_idx').on(table.status, table.lastHeartbeatAt),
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
