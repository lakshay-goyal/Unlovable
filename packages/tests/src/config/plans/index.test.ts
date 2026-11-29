import { describe, expect, test } from 'bun:test';

import { withoutComponentSources } from '@repo/config/src/plans/index.ts';
import type { GeneratedPlan, RetrievedComponent } from '@repo/types';

const COMPONENT: RetrievedComponent = {
  componentType: 'HeroSection',
  category: 'Components',
  title: 'Floating icons hero',
  source: 'Components/HeroSection/1.md',
  similarity: 0.8,
  impactWeight: 1,
  score: 0.8,
  priority: 1,
  excerpt: 'A hero with floating icons',
  content: 'export function Hero() { return <section />; }',
};

describe('withoutComponentSources', () => {
  test('clears each component source but keeps its metadata, excerpt and the rest of the plan', () => {
    const plan: GeneratedPlan = {
      title: 'Landing page',
      summary: 'A landing page.',
      sections: [{ title: 'Hero', items: ['Headline'] }],
      components: [COMPONENT],
      designMarkdown: '# Design',
    };

    const publicPlan = withoutComponentSources(plan);

    expect(publicPlan).toEqual({ ...plan, components: [{ ...COMPONENT, content: '' }] });
    expect(plan.components?.[0]?.content).toBe(COMPONENT.content);
  });

  test('returns a plan without components unchanged', () => {
    const plan: GeneratedPlan = { title: 'Stub', summary: 'Build mode.', sections: [] };

    expect(withoutComponentSources(plan)).toEqual(plan);
  });
});
