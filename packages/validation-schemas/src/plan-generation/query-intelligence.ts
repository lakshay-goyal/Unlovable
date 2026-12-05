import { z } from 'zod';

/**
 * Loose schema for the raw validation reply. Models phrase verdicts many ways (`"isValid": "yes"`,
 * `"status": "accepted"`, `"verdict": "valid"`), so verdict fields are read as unknown and coerced
 * downstream, and a malformed optional field is dropped instead of failing the whole reply.
 */
export const validationSchema = z
  .object({
    status: z.unknown().optional(),
    isValid: z.unknown().optional(),
    valid: z.unknown().optional(),
    verdict: z.unknown().optional(),
    decision: z.unknown().optional(),
    confidence: z.coerce.number().min(0).max(1).optional().catch(undefined),
    reason: z.string().trim().min(1).optional().catch(undefined),
    normalizedQuery: z.string().trim().min(1).optional().catch(undefined),
    rejectedCategories: z
      .preprocess((value) => (typeof value === 'string' ? [value] : value), z.array(z.string()))
      .optional()
      .catch(undefined),
  })
  .passthrough();

export type RawValidation = z.infer<typeof validationSchema>;

/**
 * Upper bound for the enhanced prompt. The query model may answer up to 600 tokens
 * (about 2,400 characters of English, more for code-heavy text), so the limit sits above
 * that: a long but complete brief must not fail the whole plan.
 */
const ENHANCED_PROMPT_MAX_CHARACTERS = 4_000;

/** Strict schema for the structured meaning metadata produced for a valid query. */
export const meaningSchema = z.object({
  intent: z.string().min(1).max(160),
  conciseSummary: z.string().min(1).max(500),
  enhancedPrompt: z.string().min(1).max(ENHANCED_PROMPT_MAX_CHARACTERS),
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
