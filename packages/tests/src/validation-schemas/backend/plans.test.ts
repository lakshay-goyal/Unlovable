import { describe, expect, test } from 'bun:test';

import { parsePlanConfig } from '@repo/utils/env/services/plan-generation';
import { CreatePlanSchema } from '@repo/validation-schemas/backend/plans';

describe('CreatePlanSchema prompt length', () => {
  const workerLimit = parsePlanConfig({}).PLAN_QUERY_MAX_CHARACTERS;

  test('a prompt at the plan worker limit is accepted', () => {
    const result = CreatePlanSchema.safeParse({
      prompt: 'x'.repeat(workerLimit),
      techStack: 'reactjs',
      mode: 'plan',
    });

    expect(result.success).toBe(true);
  });

  test('a prompt the plan worker would reject is refused by the API with a clear message', () => {
    const result = CreatePlanSchema.safeParse({
      prompt: 'x'.repeat(workerLimit + 1),
      techStack: 'reactjs',
      mode: 'plan',
    });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(
      `Prompt must be at most ${workerLimit} characters.`
    );
  });
});
