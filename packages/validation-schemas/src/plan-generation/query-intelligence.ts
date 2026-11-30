import { z } from 'zod';

/**
 * Loose schema for the raw validation response. Every field is optional and
 * unknown keys pass through, so a partially-shaped LLM reply is normalized
 * downstream rather than rejected.
 */
export const validationSchema = z
  .object({
    status: z.enum(['valid', 'invalid', 'rejected']).optional(),
    isValid: z.union([z.boolean(), z.enum(['valid', 'invalid', 'rejected'])]).optional(),
    confidence: z.number().min(0).max(1).optional(),
    reason: z.string().min(1).max(400).optional(),
    normalizedQuery: z.string().min(1).max(1_000).optional(),
    rejectedCategories: z.array(z.string().min(1).max(80)).max(8).optional(),
  })
  .passthrough();

export type RawValidation = z.infer<typeof validationSchema>;

/** Strict schema for the structured meaning metadata produced for a valid query. */
export const meaningSchema = z.object({
  intent: z.string().min(1).max(160),
  conciseSummary: z.string().min(1).max(500),
  enhancedPrompt: z.string().min(1).max(1_500),
  targetAudience: z.string().min(1).max(160),
  requestedOutcome: z.string().min(1).max(180),
  constraints: z.array(z.string().min(1).max(180)).max(8),
  assumptions: z.array(z.string().min(1).max(180)).max(8),
  missingContext: z.array(z.string().min(1).max(180)).max(8),
});

export const meaningMetadataSchema = meaningSchema.omit({ enhancedPrompt: true });
export const meaningModelOutputSchema = meaningMetadataSchema.extend({
  enhancedPrompt: z.string().optional(),
});
