import { z } from 'zod';

import {
  previewSessionStatuses,
  revisionSources,
  turnFailureReasons,
  turnKinds,
  type ProjectStreamEvent,
} from '@repo/shared-types/projects';

import { previewUrlSchema, streamLogLevelSchema } from './codegen-stream-events';
import { parseWithStreamEventSchema } from './stream-event-parsing';

import type {
  AssertTrue,
  SameStreamEventShape,
} from '@repo/shared-types/validation-schemas/events/stream-event-schema';

const turnKindSchema = z.enum(turnKinds);
const turnFailureReasonSchema = z.enum(turnFailureReasons);
const revisionSourceSchema = z.enum(revisionSources);

const editApplyStrategySchema = z.enum([
  'exact',
  'whitespace',
  'fuzzy',
  'self_correct',
  'file_rewrite',
  'create',
  'delete',
]);

const previewProgressStatusSchema = z.enum([
  ...previewSessionStatuses,
  'installing',
  'starting',
  'applying',
]);

const projectIds = {
  projectId: z.string(),
  createdAt: z.string(),
};

const projectStreamEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('turn_queued'),
    ...projectIds,
    turnId: z.string(),
    kind: turnKindSchema,
  }),
  z.object({
    type: z.literal('turn_started'),
    ...projectIds,
    turnId: z.string(),
    kind: turnKindSchema,
  }),
  z.object({
    type: z.literal('llm_delta'),
    ...projectIds,
    turnId: z.string(),
    chunkIndex: z.number(),
    delta: z.string(),
  }),
  z.object({
    type: z.literal('edit_applied'),
    ...projectIds,
    turnId: z.string(),
    path: z.string(),
    strategy: editApplyStrategySchema,
  }),
  z.object({
    type: z.literal('edit_failed'),
    ...projectIds,
    turnId: z.string(),
    path: z.string(),
    reason: z.string(),
  }),
  z.object({
    type: z.literal('revision_committed'),
    ...projectIds,
    turnId: z.string().nullable(),
    revisionId: z.string(),
    revisionNumber: z.number(),
    source: revisionSourceSchema,
    fileCount: z.number(),
    changedPaths: z.array(z.string()),
  }),
  z.object({
    type: z.literal('turn_completed'),
    ...projectIds,
    turnId: z.string(),
    revisionId: z.string().nullable(),
    summary: z.string().nullable(),
  }),
  z.object({
    type: z.literal('turn_failed'),
    ...projectIds,
    turnId: z.string(),
    reason: turnFailureReasonSchema,
    message: z.string(),
  }),
  z.object({
    type: z.literal('preview_status'),
    ...projectIds,
    revisionId: z.string().nullable(),
    status: previewProgressStatusSchema,
    message: z.string(),
  }),
  z.object({
    type: z.literal('preview_ready'),
    ...projectIds,
    revisionId: z.string(),
    sandboxId: z.string(),
    previewUrl: previewUrlSchema,
  }),
  z.object({
    type: z.literal('preview_failed'),
    ...projectIds,
    revisionId: z.string().nullable(),
    message: z.string(),
    willRepair: z.boolean(),
  }),
  z.object({
    type: z.literal('stage_log'),
    ...projectIds,
    turnId: z.string().nullable(),
    stage: z.string(),
    level: streamLogLevelSchema,
    message: z.string(),
  }),
]);

/** @public Compile-time assertion. Fails `check-types` when the schema and `ProjectStreamEvent` drift apart. */
export type ProjectStreamEventSchemaMatchesType = AssertTrue<
  SameStreamEventShape<z.infer<typeof projectStreamEventSchema>, ProjectStreamEvent>
>;

/** Validates a project event read from Redis; throws `InvalidStreamEventError` when malformed. */
export function parseProjectStreamEvent(raw: unknown): ProjectStreamEvent {
  return parseWithStreamEventSchema<ProjectStreamEvent>(projectStreamEventSchema, raw);
}
