import { z } from 'zod';

import { parseWithStreamEventSchema } from './stream-event-parsing';

import type { PlanStreamEvent } from '@repo/shared-types';
import type {
  AssertTrue,
  SameStreamEventShape,
} from '@repo/shared-types/validation-schemas/events/stream-event-schema';

export const queryValidationResultSchema = z.object({
  status: z.enum(['valid', 'invalid']),
  isValid: z.boolean(),
  confidence: z.number(),
  reason: z.string(),
  normalizedQuery: z.string(),
  rejectedCategories: z.array(z.string()),
});

export const queryMeaningSchema = z.object({
  intent: z.string(),
  conciseSummary: z.string(),
  enhancedPrompt: z.string(),
  targetAudience: z.string(),
  requestedOutcome: z.string(),
  constraints: z.array(z.string()),
  assumptions: z.array(z.string()),
  missingContext: z.array(z.string()),
});

export const generatedPlanSectionSchema = z.object({
  title: z.string(),
  items: z.array(z.string()),
});

export const retrievedComponentSchema = z.object({
  componentType: z.string(),
  category: z.string(),
  title: z.string(),
  source: z.string(),
  similarity: z.number(),
  impactWeight: z.number(),
  score: z.number(),
  priority: z.number(),
  excerpt: z.string(),
  content: z.string(),
});

export const designDocumentSchema = z.object({
  markdown: z.string(),
  components: z.array(retrievedComponentSchema),
});

export const generatedPlanSchema = z.object({
  title: z.string(),
  summary: z.string(),
  sections: z.array(generatedPlanSectionSchema),
  components: z.array(retrievedComponentSchema).optional(),
  designMarkdown: z.string().optional(),
});

const planIds = {
  jobId: z.string(),
  planId: z.string(),
  createdAt: z.string(),
};

export const planStreamEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('queued'), ...planIds, message: z.string() }),
  z.object({
    type: z.literal('claimed'),
    ...planIds,
    workerId: z.string(),
    message: z.string(),
  }),
  z.object({
    type: z.literal('query_validation'),
    ...planIds,
    workerId: z.string(),
    validation: queryValidationResultSchema,
  }),
  z.object({
    type: z.literal('query_meaning'),
    ...planIds,
    workerId: z.string(),
    meaning: queryMeaningSchema,
  }),
  z.object({
    type: z.literal('query_meaning_delta'),
    ...planIds,
    workerId: z.string(),
    delta: z.string(),
  }),
  z.object({
    type: z.literal('components_retrieved'),
    ...planIds,
    workerId: z.string(),
    components: z.array(retrievedComponentSchema),
  }),
  z.object({
    type: z.literal('design_doc_delta'),
    ...planIds,
    workerId: z.string(),
    delta: z.string(),
  }),
  z.object({
    type: z.literal('design_doc'),
    ...planIds,
    workerId: z.string(),
    design: designDocumentSchema,
  }),
  z.object({
    type: z.literal('chunk'),
    ...planIds,
    workerId: z.string(),
    chunkIndex: z.number(),
    content: generatedPlanSectionSchema,
  }),
  z.object({
    type: z.literal('completed'),
    ...planIds,
    workerId: z.string(),
    plan: generatedPlanSchema,
  }),
  z.object({
    type: z.literal('error'),
    ...planIds,
    workerId: z.string().optional(),
    message: z.string(),
  }),
  z.object({ type: z.literal('heartbeat'), ...planIds }),
]);

/** Fails `check-types` when the schema and `PlanStreamEvent` drift apart. */
export type PlanStreamEventSchemaMatchesType = AssertTrue<
  SameStreamEventShape<z.infer<typeof planStreamEventSchema>, PlanStreamEvent>
>;

/** Validates a plan event read from Redis; throws `InvalidStreamEventError` when it is malformed. */
export function parsePlanStreamEvent(raw: unknown): PlanStreamEvent {
  return parseWithStreamEventSchema<PlanStreamEvent>(planStreamEventSchema, raw);
}
