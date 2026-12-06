import { describe, expect, test } from 'bun:test';

import { MOBILE_HOME_SUGGESTIONS } from '@repo/utils/constants/clients/mobile';
import { unlovableLandingConfig } from '@repo/utils/constants/clients/ui';
import { PLAN_PROMPT_MAX_CHARACTERS } from '@repo/utils/constants/generation/app';

const samplePrompts = [
  ...unlovableLandingConfig.hero.examplePrompts.map(({ label, prompt }) => ({ label, prompt })),
  ...MOBILE_HOME_SUGGESTIONS.map(({ label, prompt }) => ({ label, prompt })),
];

describe('client sample prompts', () => {
  test.each(samplePrompts.map((sample) => [sample.label, sample.prompt] as const))(
    '"%s" sends a detailed prompt within the plan prompt limit',
    (label, prompt) => {
      expect(prompt.length).toBeLessThanOrEqual(PLAN_PROMPT_MAX_CHARACTERS);
      expect(prompt.length).toBeGreaterThan(label.length * 4);
    }
  );
});
