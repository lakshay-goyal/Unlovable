/**
 * Design pipeline: vector retrieval → anchor ranking → long-format design.md.
 * Runs after query meaning is extracted and turns the request into a complete,
 * UI-ready plan grounded in the component vector library. This barrel is the
 * module's public surface.
 */
/**
 * Design pipeline: vector retrieval → anchor ranking → long-format design.md.
 * Runs after query meaning is extracted and turns the request into a complete,
 * UI-ready plan grounded in the component vector library. This barrel is the
 * module's public surface.
 */
import { logGenerationPipelineEvent, type GeneratedPlan } from '@repo/service-integrations/plans';

import { LlmFinishReasonError } from '../prompt-analysis/model-response-completion-checks';
import { isLlmTimeoutError } from '../prompt-analysis/openrouter-prompt-analysis-model';

import { retrieveRankedComponents } from './component-library-retrieval';
import { streamDesignDocument } from './design-document-generator';
import { buildFallbackDesignMarkdown, buildGeneratedPlan } from './generated-plan-builder';

import type { PlanMode, QueryMeaning, RetrievedComponent, TechStack } from '@repo/shared-types';
import type { DesignPlanCallbacks } from '@repo/shared-types/plan-generation-worker/features/plans/design-plan-generation/index';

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
 * model failure falls back to a component-derived markdown. A design reply that was
 * cut off (non-stop finish reason) or timed out is not degraded: it fails the plan,
 * because LLM finish reasons other than a normal stop and timeouts are failures.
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
    logGenerationPipelineEvent('info', 'design.retrieval.ranked', {
      components: components.length,
    });
  } catch (error) {
    logGenerationPipelineEvent('error', 'design.retrieval.failed', { error: errorMessage(error) });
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
    logGenerationPipelineEvent('info', 'design.doc.success', { characters: designMarkdown.length });
  } catch (error) {
    logGenerationPipelineEvent('error', 'design.doc.failed', { error: errorMessage(error) });
    if (error instanceof LlmFinishReasonError || isLlmTimeoutError(error)) throw error;
    designMarkdown = buildFallbackDesignMarkdown(meaning, publicComponents);
  }

  return buildGeneratedPlan(meaning, components, designMarkdown);
}
