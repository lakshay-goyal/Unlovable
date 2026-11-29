import type {
  GeneratedPlan,
  GeneratedPlanSection,
  QueryMeaning,
  RetrievedComponent,
} from '@repo/shared-types';

/** One-line summary of a ranked component for plan sections. */
function describeComponentLine(component: RetrievedComponent): string {
  const match = `${Math.round(component.similarity * 100)}% match`;
  const impact = `impact ${component.impactWeight.toFixed(2)}`;
  const origin = component.source || component.title;

  return `#${component.priority} ${component.componentType} — ${match}, ${impact} (${origin})`;
}

/**
 * Minimal design.md used when the design model is unavailable, so the plan still
 * surfaces the retrieved components and the request intent.
 */
export function buildFallbackDesignMarkdown(
  meaning: QueryMeaning,
  components: RetrievedComponent[]
): string {
  const lines: string[] = [
    '# Design Overview',
    '',
    meaning.conciseSummary || meaning.requestedOutcome || meaning.intent,
    '',
    '## Component Inventory',
    '',
  ];

  if (components.length) {
    for (const component of components) {
      lines.push(
        `### #${component.priority} ${component.componentType}`,
        '',
        `- Source: ${component.source || component.title}`,
        `- Cosine match: ${Math.round(component.similarity * 100)}%`,
        `- Impact weight: ${component.impactWeight.toFixed(2)}`,
        ''
      );
    }
  } else {
    lines.push('_No components were retrieved from the vector library._', '');
  }

  return lines.join('\n');
}

/**
 * Assemble the {@link GeneratedPlan} from the extracted meaning, the ranked
 * components, and the streamed design.md. Sections give the plan page a
 * structured summary alongside the full markdown brief.
 */
export function buildGeneratedPlan(
  meaning: QueryMeaning,
  components: RetrievedComponent[],
  designMarkdown: string
): GeneratedPlan {
  const sections: GeneratedPlanSection[] = [];

  if (components.length) {
    sections.push({
      title: 'Components from the vector library',
      items: components.map(describeComponentLine),
    });
    sections.push({
      title: 'Build order',
      items: components.map(
        (component) => `Step ${component.priority}: integrate ${component.componentType}`
      ),
    });
  }

  return {
    title: meaning.conciseSummary || 'Generated design plan',
    summary: meaning.requestedOutcome || meaning.conciseSummary || meaning.intent,
    sections,
    components,
    designMarkdown,
  };
}
