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
export const ENHANCED_PROMPT_MAX_CHARACTERS = 4_000;

/** Stored limits for the meaning metadata. The model output is clamped to these, never rejected. */
export const MEANING_LIMITS = {
  intent: 160,
  conciseSummary: 500,
  targetAudience: 160,
  requestedOutcome: 180,
  listItem: 180,
  listItems: 8,
} as const;

/** Strict schema for the structured meaning metadata produced for a valid query. */
export const meaningSchema = z.object({
  intent: z.string().min(1).max(MEANING_LIMITS.intent),
  conciseSummary: z.string().min(1).max(MEANING_LIMITS.conciseSummary),
  enhancedPrompt: z.string().min(1).max(ENHANCED_PROMPT_MAX_CHARACTERS),
  targetAudience: z.string().min(1).max(MEANING_LIMITS.targetAudience),
  requestedOutcome: z.string().min(1).max(MEANING_LIMITS.requestedOutcome),
  constraints: z
    .array(z.string().min(1).max(MEANING_LIMITS.listItem))
    .max(MEANING_LIMITS.listItems),
  assumptions: z
    .array(z.string().min(1).max(MEANING_LIMITS.listItem))
    .max(MEANING_LIMITS.listItems),
  missingContext: z
    .array(z.string().min(1).max(MEANING_LIMITS.listItem))
    .max(MEANING_LIMITS.listItems),
});

export const meaningMetadataSchema = meaningSchema.omit({ enhancedPrompt: true });

/**
 * Collapse whitespace and cut `value` to at most `maxCharacters`, preferring a word boundary and
 * ending a cut text with an ellipsis. A long prompt makes the model write long answers; those are
 * shortened here instead of failing the plan.
 */
export function clampText(value: string, maxCharacters: number): string {
  const text = value.replace(/\s+/g, ' ').trim();
  if (text.length <= maxCharacters) {
    return text;
  }
  const cut = text.slice(0, maxCharacters - 1);
  const lastSpace = cut.lastIndexOf(' ');
  const wordCut = lastSpace > maxCharacters * 0.6 ? cut.slice(0, lastSpace) : cut;
  return `${wordCut.replace(/[\s,;:.-]+$/, '')}…`;
}

function lenientText(maxCharacters: number) {
  return z.preprocess(
    (value) => (typeof value === 'string' ? clampText(value, maxCharacters) : value),
    z.string().min(1).max(maxCharacters)
  );
}

/** A list the model may send as a string, too many items, too-long items or with empty entries. */
const lenientList = z.preprocess(
  (value) => {
    const items = typeof value === 'string' ? [value] : (value ?? []);
    if (!Array.isArray(items)) {
      return [];
    }
    return items
      .filter((item): item is string => typeof item === 'string')
      .map((item) => clampText(item, MEANING_LIMITS.listItem))
      .filter((item) => item.length > 0)
      .slice(0, MEANING_LIMITS.listItems);
  },
  z.array(z.string().min(1).max(MEANING_LIMITS.listItem)).max(MEANING_LIMITS.listItems)
);

/**
 * Schema for the raw meaning reply. It accepts what a model really sends for a long prompt
 * (more than 8 constraints, long sentences, a single string instead of a list) and clamps it to
 * the stored limits, so its output always satisfies {@link meaningMetadataSchema}.
 */
export const meaningModelOutputSchema = z.object({
  intent: lenientText(MEANING_LIMITS.intent),
  conciseSummary: lenientText(MEANING_LIMITS.conciseSummary),
  targetAudience: lenientText(MEANING_LIMITS.targetAudience),
  requestedOutcome: lenientText(MEANING_LIMITS.requestedOutcome),
  constraints: lenientList,
  assumptions: lenientList,
  missingContext: lenientList,
});
