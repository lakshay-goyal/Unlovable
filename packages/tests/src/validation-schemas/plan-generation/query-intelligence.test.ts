import { describe, expect, test } from 'bun:test';

import {
  clampText,
  meaningMetadataSchema,
  meaningModelOutputSchema,
} from '@repo/validation-schemas/src/plan-generation/query-intelligence.ts';

describe('clampText', () => {
  test('keeps short text and collapses its whitespace', () => {
    expect(clampText('  Warm   cream\npalette ', 50)).toBe('Warm cream palette');
  });

  test('cuts long text at a word boundary within the limit and marks the cut', () => {
    const text = 'A newsletter signup with a ten percent first order code and a long explanation';
    const clamped = clampText(text, 40);

    expect(clamped.length).toBeLessThanOrEqual(40);
    expect(clamped.endsWith('…')).toBe(true);
    expect(text.startsWith(clamped.slice(0, -1))).toBe(true);
  });
});

describe('meaningModelOutputSchema', () => {
  test('clamps an over-long reply so it always satisfies the stored schema', () => {
    const reply = {
      intent: 'x '.repeat(200),
      conciseSummary: 'Summary',
      targetAudience: 'Everyone',
      requestedOutcome: 'Outcome',
      constraints: Array.from(
        { length: 12 },
        (_, index) => `Constraint ${index} ${'y'.repeat(300)}`
      ),
      assumptions: null,
      missingContext: undefined,
    };

    const parsed = meaningModelOutputSchema.parse(reply);

    expect(parsed.constraints).toHaveLength(8);
    expect(parsed.assumptions).toEqual([]);
    expect(parsed.missingContext).toEqual([]);
    expect(meaningMetadataSchema.safeParse(parsed).success).toBe(true);
  });

  test('still rejects a reply with no intent so the caller can repair it', () => {
    const result = meaningModelOutputSchema.safeParse({
      conciseSummary: 'Summary',
      targetAudience: 'Everyone',
      requestedOutcome: 'Outcome',
    });

    expect(result.success).toBe(false);
  });
});
