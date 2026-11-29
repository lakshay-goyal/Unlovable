/**
 * Design pipeline: vector retrieval → anchor ranking → long-format design.md.
 * Runs after query meaning is extracted and turns the request into a complete,
 * UI-ready plan grounded in the component vector library. This barrel is the
 * module's public surface.
 */
import { logPlanProcess, type GeneratedPlan } from '@repo/config/plans';

import { streamDesignDocument } from './design-doc';
import { buildFallbackDesignMarkdown, buildGeneratedPlan } from './plan-builder';
import { retrieveRankedComponents } from './retrieval';

import type { PlanMode, QueryMeaning, RetrievedComponent, TechStack } from '@repo/types';
import type { DesignPlanCallbacks } from '@repo/types/planGeneration/features/plans/design/index';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown error';
}

/**
 * Drop the heavy full-source `content` for the `components_retrieved` event: clients only need the
 * metadata and excerpt. The returned plan keeps the full source, because it is stored and handed to
 * codegen; `runPlanJob` strips it again before publishing the plan.
 */
function stripComponentContent(components: RetrievedComponent[]): RetrievedComponent[] {
  return components.map((component) => ({ ...component, content: '' }));
}

/**
 * Build a full design plan for an already-validated, meaning-extracted query.
 *
 * Retrieval and design generation degrade independently: a vector-store or
 * embeddings failure still yields a design from the meaning alone, and a design
 * model failure falls back to a component-derived markdown — the job always
 * completes with a usable plan.
 */
export async function buildDesignPlan(input: {
  meaning: QueryMeaning;
  techStack: TechStack;
  mode: PlanMode;
  callbacks?: DesignPlanCallbacks;
}): Promise<GeneratedPlan> {
  const { meaning, techStack, mode, callbacks } = input;

  let components: RetrievedComponent[] = [];

  try {
    components = await retrieveRankedComponents(meaning.enhancedPrompt);
    logPlanProcess('info', 'design.retrieval.ranked', { components: components.length });
  } catch (error) {
    logPlanProcess('error', 'design.retrieval.failed', { error: errorMessage(error) });
  }

  // Full `content` feeds the design model and is stored for codegen; events carry the slim view.
  const publicComponents = stripComponentContent(components);

  if (components.length && callbacks?.onComponentsRetrieved) {
    await callbacks.onComponentsRetrieved(publicComponents);
  }

  let designMarkdown: string;

  try {
    designMarkdown = await streamDesignDocument(
      { meaning, techStack, mode, components },
      callbacks?.onDesignDocDelta
    );
    logPlanProcess('info', 'design.doc.success', { characters: designMarkdown.length });
  } catch (error) {
    logPlanProcess('error', 'design.doc.failed', { error: errorMessage(error) });
    designMarkdown = buildFallbackDesignMarkdown(meaning, publicComponents);
  }

  return buildGeneratedPlan(meaning, components, designMarkdown);
}

export { retrieveRankedComponents } from './retrieval';
export { rankComponents } from './ranking';
export { streamDesignDocument } from './design-doc';
