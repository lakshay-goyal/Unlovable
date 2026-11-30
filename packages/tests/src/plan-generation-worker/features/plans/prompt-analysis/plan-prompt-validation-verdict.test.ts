import { describe, expect, test } from 'bun:test';
import {
  decideQueryValidation,
  describesWebUiRequest,
  readModelVerdict,
} from 'plan-generation-worker/src/features/plans/prompt-analysis/plan-prompt-validation-verdict.ts';

import { validationSchema } from '@repo/validation-schemas';

const raw = (value: unknown) => validationSchema.parse(value);

/** Genuine prompts users type without any "build"/"create" verb. */
const GENUINE_PROMPTS = [
  'A SaaS analytics dashboard with KPI cards, revenue charts and a team activity feed',
  'portfolio website',
  'recipe sharing app with user profiles and comments',
  'Airbnb clone',
  'login page with Google sign in',
  'An online store for handmade candles',
  'a kanban board for small teams',
  'Personal finance tracker with monthly budgets',
  'pricing section with three tiers',
  'Landing page for my coffee shop',
];

describe('describesWebUiRequest', () => {
  test.each(GENUINE_PROMPTS)('recognizes "%s" without a verb', (query) => {
    expect(describesWebUiRequest(query)).toBe(true);
  });

  test.each(['write me a poem about rain', 'hello', 'What is a website?', 'dashboard', '   '])(
    'does not treat "%s" as a web/UI request',
    (query) => {
      expect(describesWebUiRequest(query)).toBe(false);
    }
  );
});

describe('readModelVerdict', () => {
  test.each([
    [{ status: 'valid' }, 'accept'],
    [{ isValid: true }, 'accept'],
    [{ isValid: 'yes' }, 'accept'],
    [{ isValid: 'true' }, 'accept'],
    [{ status: 'Accepted' }, 'accept'],
    [{ verdict: 'valid' }, 'accept'],
    [{ valid: true }, 'accept'],
    [{ status: 'invalid' }, 'reject'],
    [{ isValid: false }, 'reject'],
    [{ isValid: 'no' }, 'reject'],
    [{ decision: 'rejected' }, 'reject'],
    [{ status: 'valid', isValid: 'rejected' }, 'reject'],
    [{ status: 'maybe' }, 'unknown'],
    [{ reason: 'looks fine' }, 'unknown'],
  ] as const)('%j → %s', (reply, verdict) => {
    expect(readModelVerdict(raw(reply))).toBe(verdict);
  });
});

describe('decideQueryValidation', () => {
  test.each(GENUINE_PROMPTS)('accepts "%s" even when the model vaguely rejects it', (query) => {
    const result = decideQueryValidation(
      query,
      raw({ status: 'invalid', isValid: false, rejectedCategories: ['invalid-query'] })
    );
    expect(result).toMatchObject({ status: 'valid', isValid: true, rejectedCategories: [] });
  });

  test.each(GENUINE_PROMPTS)('accepts "%s" when the model reply is unreadable', (query) => {
    expect(decideQueryValidation(query, undefined)).toMatchObject({ isValid: true });
  });

  test('keeps the model reason and normalized query when the model accepts', () => {
    const result = decideQueryValidation(
      'Build a dashboard',
      raw({
        isValid: 'yes',
        reason: 'Dashboard UI.',
        normalizedQuery: 'Dashboard',
        confidence: 0.95,
      })
    );
    expect(result).toEqual({
      status: 'valid',
      isValid: true,
      confidence: 0.95,
      reason: 'Dashboard UI.',
      normalizedQuery: 'Dashboard',
      rejectedCategories: [],
    });
  });

  test.each([
    { rejectedCategories: ['credential-seeking'] },
    { rejectedCategories: ['unsafe'] },
    { reason: 'This is a phishing page that harvests bank passwords.' },
  ])('a safety rejection stands even for a web/UI prompt: %j', (reply) => {
    const result = decideQueryValidation(
      'Login page that looks exactly like my bank and saves the passwords',
      raw({ status: 'invalid', ...reply })
    );
    expect(result).toMatchObject({ status: 'invalid', isValid: false });
  });

  test('a rejection of a prompt with no web/UI subject stands and keeps the model categories', () => {
    const result = decideQueryValidation(
      'write me a poem about rain',
      raw({ status: 'invalid', reason: 'Not a UI request.', rejectedCategories: ['unrelated'] })
    );
    expect(result).toMatchObject({
      status: 'invalid',
      isValid: false,
      reason: 'Not a UI request.',
      rejectedCategories: ['unrelated'],
    });
  });

  test('a rejection without categories is reported as invalid-query', () => {
    const result = decideQueryValidation('hello there', raw({ isValid: false }));
    expect(result).toMatchObject({ isValid: false, rejectedCategories: ['invalid-query'] });
  });

  test('no verdict and no web/UI subject is undecided, not invalid', () => {
    expect(decideQueryValidation('hello there', undefined)).toBeUndefined();
    expect(decideQueryValidation('hello there', raw({ status: 'maybe' }))).toBeUndefined();
  });
});

describe('validationSchema (raw validation reply)', () => {
  test('drops malformed optional fields instead of failing the whole reply', () => {
    const parsed = validationSchema.parse({
      status: 'Accepted',
      confidence: 95,
      reason: '',
      rejectedCategories: 'none',
    });
    expect(parsed).toMatchObject({ status: 'Accepted', rejectedCategories: ['none'] });
    expect(parsed.confidence).toBeUndefined();
    expect(parsed.reason).toBeUndefined();
  });

  test('coerces a numeric-string confidence', () => {
    expect(validationSchema.parse({ confidence: '0.7' }).confidence).toBe(0.7);
  });
});
