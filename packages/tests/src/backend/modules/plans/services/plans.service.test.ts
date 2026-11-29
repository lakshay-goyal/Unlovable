import { describe, expect, test } from 'bun:test';

import type { RetrievedComponent } from '@repo/types';

import type { PlanRow } from 'backend/src/modules/plans/repositories/plans.repository.ts';
import { toClientPlanRow } from 'backend/src/modules/plans/services/plans.service.ts';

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

function buildPlanRow(overrides: Partial<PlanRow> = {}): PlanRow {
  const createdAt = new Date('2026-11-29T09:00:00.000Z');
  return {
    id: 'plan-1',
    jobId: 'job-1',
    userId: 'user-1',
    prompt: 'Build a landing page',
    techStack: 'reactjs',
    mode: 'plan',
    status: 'completed',
    workerId: 'plan-worker-1',
    queryValidation: null,
    queryMeaning: null,
    generatedPlan: {
      title: 'Landing page',
      summary: 'A landing page.',
      sections: [],
      components: [COMPONENT],
      designMarkdown: '# Design',
    },
    errorMessage: null,
    startedAt: createdAt,
    completedAt: createdAt,
    createdAt,
    updatedAt: createdAt,
    ...overrides,
  } as PlanRow;
}

describe('toClientPlanRow', () => {
  test('a plan read by the client carries component metadata but not the stored component source', () => {
    const row = buildPlanRow();

    const clientRow = toClientPlanRow(row);

    expect(clientRow.generatedPlan).toEqual({
      title: 'Landing page',
      summary: 'A landing page.',
      sections: [],
      components: [{ ...COMPONENT, content: '' }],
      designMarkdown: '# Design',
    });
    expect((row.generatedPlan as { components: RetrievedComponent[] }).components[0]?.content).toBe(
      COMPONENT.content
    );
  });

  test('a plan that is still running has no generated plan and is returned as is', () => {
    const row = buildPlanRow({ status: 'running', generatedPlan: null });

    expect(toClientPlanRow(row)).toEqual(row);
  });
});
