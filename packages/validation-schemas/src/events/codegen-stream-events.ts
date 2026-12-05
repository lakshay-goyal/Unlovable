import { z } from 'zod';

import { parseWithStreamEventSchema } from './stream-event-parsing';

import type { CodeGenerationStreamEvent } from '@repo/shared-types';
import type {
  AssertTrue,
  SameStreamEventShape,
} from '@repo/shared-types/validation-schemas/events/stream-event-schema';

/**
 * A preview URL is rendered into an iframe with scripts allowed, so only an https URL is
 * accepted (the worker always builds `https://<e2b host>`); anything else drops the event.
 */
export const previewUrlSchema = z.url({ protocol: /^https$/ });

const codeGenerationSandboxStatusSchema = z.enum([
  'unsupported',
  'creating',
  'syncing',
  'installing',
  'building',
  'starting',
  'ready',
  'stopped',
  'failed',
]);

export const streamLogLevelSchema = z.enum(['debug', 'info', 'warn', 'error']);

const codegenIds = {
  jobId: z.string(),
  codeGenerationId: z.string(),
  planId: z.string(),
  createdAt: z.string(),
};

const codeGenerationStreamEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('queued'), ...codegenIds, message: z.string() }),
  z.object({
    type: z.literal('claimed'),
    ...codegenIds,
    workerId: z.string(),
    message: z.string(),
  }),
  z.object({
    type: z.literal('artifact_metadata'),
    ...codegenIds,
    workerId: z.string(),
    artifactId: z.string(),
    title: z.string(),
  }),
  z.object({
    type: z.literal('xml_chunk'),
    ...codegenIds,
    workerId: z.string(),
    chunkIndex: z.number(),
    delta: z.string(),
  }),
  z.object({
    type: z.literal('stage_log'),
    ...codegenIds,
    workerId: z.string().optional(),
    stage: z.string(),
    level: streamLogLevelSchema,
    message: z.string(),
    metadata: z
      .record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))
      .optional(),
  }),
  z.object({
    type: z.literal('sandbox_status'),
    ...codegenIds,
    workerId: z.string(),
    status: codeGenerationSandboxStatusSchema,
    sandboxId: z.string().optional(),
    template: z.string().optional(),
    previewUrl: previewUrlSchema.optional(),
    port: z.number().optional(),
    message: z.string(),
  }),
  z.object({
    type: z.literal('sandbox_ready'),
    ...codegenIds,
    workerId: z.string(),
    sandboxId: z.string(),
    template: z.string(),
    previewUrl: previewUrlSchema,
    port: z.number(),
  }),
  z.object({
    type: z.literal('sandbox_error'),
    ...codegenIds,
    workerId: z.string(),
    sandboxId: z.string().optional(),
    template: z.string().optional(),
    message: z.string(),
  }),
  z.object({
    type: z.literal('completed'),
    ...codegenIds,
    workerId: z.string(),
    filesCount: z.number(),
    actionsCount: z.number(),
  }),
  z.object({
    type: z.literal('error'),
    ...codegenIds,
    workerId: z.string().optional(),
    message: z.string(),
  }),
  z.object({ type: z.literal('heartbeat'), ...codegenIds }),
]);

/** @public Compile-time assertion. Fails `check-types` when the schema and `CodeGenerationStreamEvent` drift apart. */
export type CodeGenerationStreamEventSchemaMatchesType = AssertTrue<
  SameStreamEventShape<z.infer<typeof codeGenerationStreamEventSchema>, CodeGenerationStreamEvent>
>;

/** Validates a codegen event read from Redis; throws `InvalidStreamEventError` when malformed. */
export function parseCodeGenerationStreamEvent(raw: unknown): CodeGenerationStreamEvent {
  return parseWithStreamEventSchema<CodeGenerationStreamEvent>(
    codeGenerationStreamEventSchema,
    raw
  );
}
