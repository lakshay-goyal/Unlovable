import { existsSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, test } from 'bun:test';
import {
  showcaseIdeaCategoryLabels,
  showcaseIdeas,
  showcaseProjects,
} from 'web/features/landing/components/product/showcase-prompts.ts';

import { PLAN_PROMPT_MAX_CHARACTERS, techStacks } from '@repo/utils/constants/generation/app';

import { workspaceDirectory } from '../../../../../support/paths';

const allPrompts = [...showcaseProjects, ...showcaseIdeas];

describe('showcase sample prompts', () => {
  test('offers a good range of prompts across every idea category', () => {
    expect(allPrompts.length).toBeGreaterThanOrEqual(20);
    for (const category of Object.keys(showcaseIdeaCategoryLabels)) {
      expect(showcaseIdeas.filter((idea) => idea.category === category).length).toBeGreaterThan(1);
    }
  });

  test.each(allPrompts.map((item) => [item.slug, item.prompt] as const))(
    '%s fits the plan prompt limit and is a detailed brief',
    (_slug, prompt) => {
      expect(prompt.length).toBeLessThanOrEqual(PLAN_PROMPT_MAX_CHARACTERS);
      // A one-liner gives the model nothing to design from.
      expect(prompt.length).toBeGreaterThan(400);
    }
  );

  test('every prompt targets a real tech stack and has a unique slug', () => {
    for (const item of allPrompts) {
      expect(techStacks).toContain(item.techStack);
    }
    expect(new Set(allPrompts.map((item) => item.slug)).size).toBe(allPrompts.length);
  });

  test('every gallery card has its preview image', () => {
    const showcaseDirectory = path.join(workspaceDirectory('apps/web'), 'public/showcase');
    for (const project of showcaseProjects) {
      expect(existsSync(path.join(showcaseDirectory, `${project.slug}.svg`))).toBe(true);
    }
  });
});
