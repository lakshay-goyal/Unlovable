import type { GeneratedPlan } from '@repo/shared-types';

export function withoutComponentSources(plan: GeneratedPlan): GeneratedPlan {
  if (!plan.components) return plan;
  return {
    ...plan,
    components: plan.components.map((component) => ({ ...component, content: '' })),
  };
}

export function createInvalidQueryPlan(): GeneratedPlan {
  return {
    title: 'Query not valid',
    summary:
      "The query is not valid. We can't help generate code or a build plan from the provided query.",
    sections: [
      {
        title: 'Unable to generate a plan',
        items: [
          'Please provide a clear website, web app, landing page, screen, component, dashboard, form, layout, or UI generation request.',
        ],
      },
    ],
  };
}
